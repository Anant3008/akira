import { resolve } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { actionNameSchema, captureKindSchema, loadCaptureProfile } from './capture.js';
import { composeDemo } from './composition.js';
import { artifactSchema, idSchema, nextPhaseSchema, sessionSchema, SessionStore } from './session-store.js';
import { storyboardSchema, verifyStoryboard } from './storyboard.js';

const sessionRef = z.strictObject({ sessionId: idSchema });
const artifactRef = z.strictObject({ artifactId: idSchema });
const readOnly = { readOnlyHint: true, openWorldHint: false };

function result(data: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

export function registerSessionTools(server: McpServer) {
  let store: SessionStore | undefined;
  const sessions = () => store ??= new SessionStore(resolve(process.env.AKIRA_DATA_DIR || '.akira'));
  let captureProfile: ReturnType<typeof loadCaptureProfile> | undefined;
  const profile = () => captureProfile ??= loadCaptureProfile(process.env.AKIRA_CAPTURE_PROFILE);

  server.registerTool('akira_create_session', {
    description: 'Create a production session for a demo workflow.',
    inputSchema: z.strictObject({
      workflow: z.string().trim().min(1).max(2000).optional(),
      timeoutSeconds: z.number().int().min(1).max(86_400).default(3600),
    }),
    outputSchema: sessionSchema,
  }, ({ workflow, timeoutSeconds }) => result(sessions().create(workflow, timeoutSeconds)));

  server.registerTool('akira_get_session', {
    description: 'Read a production session, its deadline and its saved artifact IDs.',
    inputSchema: sessionRef,
    outputSchema: sessionSchema.extend({ artifactIds: z.array(idSchema) }),
    annotations: readOnly,
  }, ({ sessionId }) => result({ ...sessions().get(sessionId), artifactIds: sessions().artifactIds(sessionId) }));

  server.registerTool('akira_list_sessions', {
    description: 'List up to 20 recent production sessions in this data directory.',
    inputSchema: z.strictObject({}),
    outputSchema: z.object({ sessions: z.array(sessionSchema) }),
    annotations: readOnly,
  }, () => result({ sessions: sessions().recent() }));

  server.registerTool('akira_advance_session', {
    description: 'Advance an active session. Provide the storyboard artifact ID for PLANNED or the verification report ID for EDITING. VERIFYING can return to RECORDING for recapture.',
    inputSchema: sessionRef.extend({ phase: nextPhaseSchema, artifactId: idSchema.optional() }),
    outputSchema: sessionSchema,
  }, ({ sessionId, phase, artifactId }) => result(sessions().advance(sessionId, phase, artifactId)));

  server.registerTool('akira_cancel_session', {
    description: 'Stop further work on an active session and keep its artifacts available.',
    inputSchema: sessionRef,
    outputSchema: sessionSchema,
  }, ({ sessionId }) => result(sessions().cancel(sessionId)));

  server.registerTool('akira_save_artifact', {
    description: 'Save a JSON document of up to 256 KiB and return its ID. Supply only data safe to store locally.',
    inputSchema: sessionRef.extend(artifactSchema.pick({ label: true, data: true }).shape),
    outputSchema: artifactRef,
  }, ({ sessionId, label, data }) => result({ artifactId: sessions().saveArtifact(sessionId, label, data) }));

  server.registerTool('akira_get_artifact', {
    description: 'Read a saved JSON artifact by its session ID and artifact ID.',
    inputSchema: sessionRef.extend(artifactRef.shape),
    outputSchema: artifactSchema,
    annotations: readOnly,
  }, ({ sessionId, artifactId }) => result(sessions().readArtifact(sessionId, artifactId)));

  server.registerTool('akira_submit_storyboard', {
    description: 'Validate and save a storyboard during EXPLORING. Define scene checks before recording.',
    inputSchema: sessionRef.extend({ storyboard: storyboardSchema }),
    outputSchema: artifactRef,
  }, ({ sessionId, storyboard }) => result({ artifactId: sessions().saveArtifact(sessionId, 'Storyboard', storyboard, {
    phase: 'EXPLORING', source: 'storyboard',
  }) }));

  server.registerTool('akira_verify_storyboard', {
    description: 'Evaluate the planned scenes against selected runtime artifacts in VERIFYING. Supply at most one capture per action.',
    inputSchema: sessionRef.extend({
      artifactIds: z.array(idSchema).max(192),
      blockerNotes: z.string().trim().min(1).max(2000).optional(),
    }),
    outputSchema: artifactRef.extend({ outcome: z.enum(['complete', 'partial', 'blocked']) }),
  }, ({ sessionId, artifactIds, blockerNotes }) => {
    const session = sessions().get(sessionId);
    if (session.status !== 'active' || session.phase !== 'VERIFYING' || !session.storyboardId) {
      throw new Error('Verification requires an active session in VERIFYING with a submitted storyboard.');
    }
    const storyboard = storyboardSchema.parse(sessions().readArtifact(sessionId, session.storyboardId).data);
    const captures = artifactIds.map((id) => {
      const artifact = sessions().readArtifact(sessionId, id);
      if (artifact.source !== 'capture') throw new Error('Verification requires artifacts created by the capture tools.');
      return artifact;
    });
    const report = verifyStoryboard(storyboard, captures);
    const outcome = report.outcome;
    const artifactId = sessions().saveArtifact(sessionId, 'Verification report', {
      ...report, outcome, storyboardId: session.storyboardId, recordingAttempt: session.recordingAttempt,
      blockerNotes: blockerNotes ?? null,
    }, { phase: 'VERIFYING', source: 'verification', recordingAttempt: session.recordingAttempt });
    return result({ artifactId, outcome });
  });

  server.registerTool('akira_compose_demo', {
    description: 'Build a timeline from verified scenes in EDITING. Partial demos include only scenes whose checks passed.',
    inputSchema: sessionRef,
    outputSchema: artifactRef,
  }, ({ sessionId }) => {
    const session = sessions().get(sessionId);
    if (session.status !== 'active' || session.phase !== 'EDITING' || !session.storyboardId || !session.verificationId) {
      throw new Error('Composition requires an active session in EDITING with a verification report.');
    }
    const storyboard = sessions().readArtifact(sessionId, session.storyboardId);
    const verification = sessions().readArtifact(sessionId, session.verificationId);
    const composition = composeDemo(storyboard.id, verification.id, storyboard.data, verification.data);
    return result({ artifactId: sessions().saveArtifact(sessionId, 'Composition', composition, {
      phase: 'EDITING', source: 'composition',
    }) });
  });

  server.registerTool('akira_render_demo', {
    description: 'Render a saved composition to MP4 and supporting files, or return the completed export on retry.',
    inputSchema: sessionRef.extend({ compositionId: idSchema }),
    outputSchema: z.object({ directory: z.string(), files: z.array(z.string()) }),
  }, async ({ sessionId, compositionId }, { mcpReq }) => {
    const { exportFiles, renderDemo } = await import('./render.js');
    const directory = await renderDemo(sessions(), sessionId, compositionId, mcpReq.signal);
    return result({ directory, files: exportFiles });
  });

  server.registerTool('akira_list_capture_actions', {
    description: 'List the demo capture actions configured by the local operator.',
    inputSchema: z.strictObject({}),
    outputSchema: z.object({ actions: z.array(z.object({ name: actionNameSchema, kind: captureKindSchema })) }),
    annotations: readOnly,
  }, () => result({ actions: profile().list() }));

  for (const kind of captureKindSchema.options) {
    server.registerTool(`akira_capture_${kind}`, {
      description: `Run a predefined ${kind} action during RECORDING and save filtered evidence to the session.`,
      inputSchema: sessionRef.extend({ action: actionNameSchema }),
      outputSchema: artifactRef,
    }, async ({ sessionId, action }, { mcpReq }) => {
      const session = sessions().get(sessionId);
      if (session.status !== 'active' || session.phase !== 'RECORDING') {
        throw new Error('Capturing requires an active session in the RECORDING phase.');
      }
      if (!session.storyboardId) throw new Error('Return to EXPLORING and submit a storyboard before recording.');
      const evidence = await profile().run(action, kind, session.deadlineAt, mcpReq.signal);
      const data = artifactSchema.shape.data.parse(evidence);
      return result({ artifactId: sessions().saveArtifact(sessionId, action, data, {
        phase: 'RECORDING', source: 'capture', recordingAttempt: session.recordingAttempt,
      }) });
    });
  }
}
