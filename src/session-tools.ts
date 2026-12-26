import {demoChangesSchema, editDemo} from './demo-editing.js';
import { browserExchangeSchema } from './browser-network.js';
import { directionSchema } from './direction.js';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { actionNameSchema, captureKindSchema, loadCaptureProfile } from './capture.js';
import { composeDemo, compositionSchema, editPlanSchema, storySchema, verificationEvidenceIds } from './composition.js';
import { explorationArtifactSchema, explorationSchema, validateExploration, validateProjectStoryboard } from './exploration.js';
import { inspectRepository } from './repository.js';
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
    description: 'Create a production session. Omit workflow for a whole-project demo.',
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

  server.registerTool('akira_get_recovery_state', {
    description: 'Read persisted capture operations and render state after interruption. A null artifactId means in progress or unknown outcome; never automatically repeat such a capture. Render leases expire after 30 seconds without renewal.',
    inputSchema: sessionRef, annotations: readOnly,
  }, ({sessionId}) => result({session:sessions().get(sessionId),operations:sessions().captureOperations(sessionId),render:sessions().renderRecovery(sessionId),artifactIds:sessions().artifactIds(sessionId)}));

  server.registerTool('akira_resume_session', {
    description: 'Explicitly extend a timed-out session with a new deadline and preserve its phase, captures and checkpoints. Does not resume cancelled or completed sessions, or repeat external actions.',
    inputSchema: sessionRef.extend({timeoutSeconds:z.number().int().min(1).max(86_400).default(3600)}), outputSchema:sessionSchema,
  }, ({sessionId,timeoutSeconds}) => result(sessions().resume(sessionId,timeoutSeconds)));

  server.registerTool('akira_list_sessions', {
    description: 'List up to 20 recent production sessions in this data directory.',
    inputSchema: z.strictObject({}),
    outputSchema: z.object({ sessions: z.array(sessionSchema) }),
    annotations: readOnly,
  }, () => result({ sessions: sessions().recent() }));

  server.registerTool('akira_advance_session', {
    description: 'Advance an active session. Provide the storyboard artifact ID for PLANNED or the verification report ID for EDITING. VERIFYING can return to RECORDING, or to EXPLORING for a whole-project replan.',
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

  server.registerTool('akira_inspect_repository', {
    description: 'During EXPLORING, save a bounded static inventory of the configured project root and its Compose service dependencies.',
    inputSchema: sessionRef,
    outputSchema: artifactRef,
  }, ({ sessionId }) => {
    const session = sessions().get(sessionId);
    if (session.status !== 'active' || session.phase !== 'EXPLORING') throw new Error('Repository inspection requires EXPLORING.');
    const inventory = inspectRepository(resolve(process.env.AKIRA_PROJECT_ROOT || '.'));
    return result({ artifactId: sessions().saveArtifact(sessionId, 'Repository inventory', inventory, {
      phase: 'EXPLORING', source: 'repository',
    }) });
  });

  server.registerTool('akira_submit_exploration', {
    description: 'Save source-cited architecture and workflow selection for a whole-project demo.',
    inputSchema: sessionRef.extend({ repositoryId: idSchema, exploration: explorationSchema }),
    outputSchema: artifactRef,
  }, ({ sessionId, repositoryId, exploration }) => {
    const session = sessions().get(sessionId);
    if (session.workflow !== null) throw new Error('A focused session takes its scope from the requested workflow.');
    const repository = sessions().readArtifact(sessionId, repositoryId);
    if (repository.source !== 'repository') throw new Error('Use the artifact returned by akira_inspect_repository.');
    validateExploration(exploration, z.array(z.string()).parse(repository.data.files), profile().list());
    return result({ artifactId: sessions().saveArtifact(sessionId, 'Project exploration', { repositoryId, exploration }, {
      phase: 'EXPLORING', source: 'exploration',
    }) });
  });

  server.registerTool('akira_submit_storyboard', {
    description: 'Validate and save a storyboard during EXPLORING. For backend experiments include experiment (question, bounded workload, initialConditions, intervention, anchor, measurements, successCriteria and limitations), and an evidence-linked beat per scene ordered baseline, intervention, observation, outcome. Measurements reference numeric value checks; criteria reference outcome evidence. Define checks before recording. The plan does not execute the intervention.',
    inputSchema: sessionRef.extend({ storyboard: storyboardSchema }),
    outputSchema: artifactRef,
  }, ({ sessionId, storyboard }) => {
    const session = sessions().get(sessionId);
    if (session.workflow === null) {
      if (!storyboard.explorationId) throw new Error('A whole-project storyboard must reference a submitted exploration.');
      const artifact = sessions().readArtifact(sessionId, storyboard.explorationId);
      if (artifact.source !== 'exploration') throw new Error('Use the artifact returned by akira_submit_exploration.');
      validateProjectStoryboard(storyboard, explorationArtifactSchema.parse(artifact.data).exploration);
    } else if (storyboard.explorationId) {
      throw new Error('A focused storyboard uses the requested workflow without a whole-project exploration.');
    }
    const intervention=storyboard.experiment?.intervention.action;
    if(intervention&&!profile().list().some(item=>item.kind===intervention.kind&&item.name===intervention.action))throw new Error('Experiment intervention must reference a configured capture action.');
    return result({ artifactId: sessions().saveArtifact(sessionId, 'Storyboard', storyboard, {
      phase: 'EXPLORING', source: 'storyboard',
    }) });
  });

  server.registerTool('akira_verify_storyboard', {
    description: 'Evaluate the planned scenes against selected runtime artifacts in VERIFYING. Supply at most one capture per action.',
    inputSchema: sessionRef.extend({
      artifactIds: z.array(idSchema).max(192),
      blockerNotes: z.string().trim().min(1).max(2000).optional(),
      coverageGap: z.string().trim().min(1).max(400).optional(),
    }),
    outputSchema: artifactRef.extend({ outcome: z.enum(['complete', 'partial', 'blocked']) }),
  }, ({ sessionId, artifactIds, blockerNotes, coverageGap }) => {
    const session = sessions().get(sessionId);
    if (session.status !== 'active' || session.phase !== 'VERIFYING' || !session.storyboardId) {
      throw new Error('Verification requires an active session in VERIFYING with a submitted storyboard.');
    }
    if (coverageGap && session.workflow !== null) throw new Error('Coverage gaps apply to whole-project sessions.');
    const storyboard = storyboardSchema.parse(sessions().readArtifact(sessionId, session.storyboardId).data);
    const captures = artifactIds.map((id) => {
      const artifact = sessions().readArtifact(sessionId, id);
      if (artifact.source !== 'capture') throw new Error('Verification requires artifacts created by the capture tools.');
      if (artifact.data.storyboardId !== session.storyboardId &&
          (artifact.data.storyboardId !== undefined || session.workflow === null)) {
        throw new Error('Capture evidence must belong to the currently planned storyboard.');
      }
      return artifact;
    });
    const report = verifyStoryboard(storyboard, captures);
    const outcome = coverageGap && report.outcome === 'complete' ? 'partial' : report.outcome;
    const artifactId = sessions().saveArtifact(sessionId, 'Verification report', {
      ...report, outcome, storyboardId: session.storyboardId, recordingAttempt: session.recordingAttempt,
      blockerNotes: blockerNotes ?? null, coverageGap: coverageGap ?? null,
    }, { phase: 'VERIFYING', source: 'verification', recordingAttempt: session.recordingAttempt });
    return result({ artifactId, outcome });
  });

  server.registerTool('akira_extract_browser_http', {
    description: 'Save an actual approved HTTP exchange recorded during a browser action as HTTP evidence. This does not repeat the request. Select its zero-based exchange index from the browser capture artifact.',
    inputSchema: sessionRef.extend({ browserArtifactId: idSchema, exchangeIndex:z.number().int().min(0).max(31) }), outputSchema: artifactRef,
  }, ({sessionId,browserArtifactId,exchangeIndex}) => {
    const session=sessions().get(sessionId), original=sessions().readArtifact(sessionId,browserArtifactId);
    if(session.phase!=='RECORDING' || original.source!=='capture' || original.data.kind!=='browser' || original.data.storyboardId!==session.storyboardId) throw new Error('Use a browser capture from the current recording storyboard.');
    const exchanges=z.array(browserExchangeSchema).parse(original.data.httpExchanges);
    const exchange=exchanges[exchangeIndex];
    if(!exchange) throw new Error('Browser exchange index is outside the capture.');
    const start=Date.parse(z.string().parse(original.data.recordingStartedAt));
    const data={kind:'http',action:exchange.action,request:{method:exchange.method,path:exchange.path},status:exchange.status,body:exchange.body,identifiers:exchange.identifiers,
      startedAt:new Date(start+exchange.startedMs).toISOString(),durationMs:exchange.completedMs-exchange.startedMs,storyboardId:session.storyboardId,fromBrowser:{artifactId:browserArtifactId,exchangeIndex}};
    return result({artifactId:sessions().saveArtifact(sessionId,exchange.action,data,{phase:'RECORDING',source:'capture',recordingAttempt:session.recordingAttempt})});
  });

  server.registerTool('akira_import_audio', {
    description: 'Import a local WAV soundtrack or effect into an EDITING session. Supply a file generated through Sound or provided by the user.',
    inputSchema: sessionRef.extend({ path: z.string().min(1).max(2000), label: z.string().min(1).max(100).default('Soundtrack') }),
    outputSchema: artifactRef,
  }, async ({ sessionId, path, label }) => {
    if ((await stat(path)).size > 64 * 1024 * 1024) throw new Error('Audio exceeds 64 MiB.');
    return result({ artifactId: sessions().saveAudio(sessionId, label, await readFile(path)) });
  });

  server.registerTool('akira_compose_demo', {
    description: 'Build a timeline from verified scenes in EDITING. Omit direction to infer a theme from verified browser CSS metadata and generate protocol-specific backend stages with guided inspection. Supplying direction preserves manual controls. Optionally direct shots by scene ID, zero-based verified check indexes, focus artifact ID, layout, motion, and duration. Cover all checks and fill each edited scene duration. Optional story adds opening context and a closing verified check within the project duration budget. Captions are derived from verified observations. Use direction for product theme and optional architecture. Product shots support titles, mediaStartSeconds, camera keyframes (timeSeconds, normalized x/y, zoom), and layered text, shapes and verified media with animated placement. Editorial text must describe source-supported behavior. For backend demos use direction.style=system with optional system.services (id, label, actions) and palette. System mode builds protocol-specific views and an editorial event timeline from verified captures, with correlation links only from shared-identifier checks. Use focusArtifactId to select a source surface and layout=system for backend shots in mixed demos. For expressive editing, stage.entities defines persistent surfaces, captured fields, services, verified connectors, text and shapes with IDs, normalized x/y/width/height, stacking and transform keyframes. Stable IDs interpolate across shots. Field bindings use artifactId and a path array into public data. Source changes require verified correlation and persistent fields retain their value. Backend stages honor shot.camera and shot.layers. stage.map controls map visibility and stage.transitionSeconds controls morph duration. Set system.appearance=inherit to share the product theme. Browser entities support recorded media and already-shown frozenAtMs context frames. Paired browserPhase=action/result shots can interrupt and resume one recording using mediaStartSeconds. Enable direction.cursor and shot.cursor mode=recorded for presentation-mode browser telemetry, or mode=guided with timed entity targets and click actions. Entity revealOnClick requires a matching guided click and opens captured evidence without executing an operation.',
    inputSchema: sessionRef.extend({ editPlan: editPlanSchema.optional(), story: storySchema.optional(), direction: directionSchema.optional() }),
    outputSchema: artifactRef,
  }, ({ sessionId, editPlan, story, direction }) => {
    const session = sessions().get(sessionId);
    if (session.status !== 'active' || session.phase !== 'EDITING' || !session.storyboardId || !session.verificationId) {
      throw new Error('Composition requires an active session in EDITING with a verification report.');
    }
    const storyboard = sessions().readArtifact(sessionId, session.storyboardId);
    const verification = sessions().readArtifact(sessionId, session.verificationId);
    const plan = storyboardSchema.parse(storyboard.data);
    const architecture = plan.explorationId
      ? explorationArtifactSchema.parse(sessions().readArtifact(sessionId, plan.explorationId).data).exploration : undefined;
    const captures = verificationEvidenceIds(verification.data).map((id) => sessions().readArtifact(sessionId, id));
    if (direction?.audio) sessions().readAudio(sessionId, direction.audio.artifactId);
    for (const effect of direction?.effects ?? []) sessions().readAudio(sessionId, effect.artifactId);
    const composition = composeDemo(storyboard.id, verification.id, plan, verification.data, architecture, captures, editPlan, story, direction);
    return result({ artifactId: sessions().saveArtifact(sessionId, 'Composition', composition, {
      phase: 'EDITING', source: 'composition',
    }) });
  });

  server.registerTool('akira_edit_demo', {
    description: 'Revise a saved composition during EDITING. Translate the user natural-language instruction into explicit changes: shot duration, editorial title/subtitle, theme, camera focus on an entity or coordinates, static entity geometry, or music volume. Read the composition to resolve scene IDs, zero-based shot indexes and entity IDs. Ask for clarification when a target is ambiguous; do not guess. Keep changes limited to the instruction. Unsupported requests require compose_demo or an explanation, not silent partial edits. The tool validates changes against the original storyboard and evidence, saves a new revision and keeps its parent. Preview the returned composition before rendering. It does not call another language model or recapture actions.',
    inputSchema:sessionRef.extend({compositionId:idSchema,instruction:z.string().trim().min(1).max(2000),changes:demoChangesSchema}),
    outputSchema:artifactRef.extend({parentCompositionId:idSchema,appliedChanges:demoChangesSchema}),
  },({sessionId,compositionId,instruction,changes})=>{
    const session=sessions().get(sessionId),base=sessions().readArtifact(sessionId,compositionId);
    if(session.status!=='active'||session.phase!=='EDITING'||base.source!=='composition'||base.data.storyboardId!==session.storyboardId||base.data.verificationId!==session.verificationId)throw new Error('Editing requires a current verified composition in an active EDITING session.');
    const plan=storyboardSchema.parse(sessions().readArtifact(sessionId,session.storyboardId!).data);
    const report=sessions().readArtifact(sessionId,session.verificationId!).data;
    const architecture=plan.explorationId?explorationArtifactSchema.parse(sessions().readArtifact(sessionId,plan.explorationId).data).exploration:undefined;
    const captures=verificationEvidenceIds(report).map(id=>sessions().readArtifact(sessionId,id));
    const composition=editDemo(compositionSchema.parse(base.data),changes,plan,report,architecture,captures);
    composition.revision={parentCompositionId:compositionId,instruction,changes};
    const artifactId=sessions().saveArtifact(sessionId,'Edited composition',composition,{phase:'EDITING',source:'composition'});
    return result({artifactId,parentCompositionId:compositionId,appliedChanges:changes});
  });

  server.registerTool('akira_preview_demo', {
    description: 'Render up to eight actual review frames from a verified composition in EDITING. Inspect the returned images and timing warnings, revise the edit plan, and preview again before final rendering.',
    inputSchema: sessionRef.extend({ compositionId: idSchema, frames: z.array(z.number().int().nonnegative()).min(1).max(8).optional() }),
    outputSchema: z.object({ frames: z.array(z.number()), candidateFrames: z.array(z.number()), warnings: z.array(z.string()) }),
    annotations: readOnly,
  }, async ({ sessionId, compositionId, frames }, { mcpReq }) => {
    const { previewDemo } = await import('./render.js');
    const { images, ...metadata } = await previewDemo(sessions(), sessionId, compositionId, frames, mcpReq.signal);
    return { structuredContent: metadata, content: [
      { type: 'text' as const, text: JSON.stringify(metadata) },
      ...images.flatMap(({ frame, data }) => [{ type: 'text' as const, text: `Frame ${frame}` }, { type: 'image' as const, data, mimeType: 'image/jpeg' }]),
    ] };
  });

  server.registerTool('akira_render_demo', {
    description: 'Render a saved composition to MP4 and supporting files, or return the completed export on retry.',
    inputSchema: sessionRef.extend({ compositionId: idSchema }),
    outputSchema: z.object({ directory: z.string(), files: z.array(z.string()) }),
  }, async ({ sessionId, compositionId }, { mcpReq }) => {
    const { renderDemo } = await import('./render.js');
    return result(await renderDemo(sessions(), sessionId, compositionId, mcpReq.signal));
  });

  server.registerTool('akira_list_capture_actions', {
    description: 'List the demo capture actions configured by the local operator.',
    inputSchema: z.strictObject({}),
    outputSchema: z.object({ actions: z.array(z.object({ name: actionNameSchema, kind: captureKindSchema, viaBrowser:actionNameSchema.optional() })) }),
    annotations: readOnly,
  }, () => result({ actions: profile().list() }));

  for (const kind of captureKindSchema.options) {
    server.registerTool(`akira_capture_${kind}`, {
      description: `Run a predefined ${kind} action during RECORDING and save filtered evidence. Retries reuse the same operationKey (defaults to kind:action). Saved results are returned without repeating execution. Unknown outcomes block replay. Use a new key only to intentionally execute again after checking the target system.`,
      inputSchema: sessionRef.extend({ action: actionNameSchema, operationKey: z.string().regex(/^[a-zA-Z0-9:_-]{1,160}$/).optional() }),
      outputSchema: artifactRef,
    }, async ({ sessionId, action, operationKey }, { mcpReq }) => {
      const session = sessions().get(sessionId);
      if (session.status !== 'active' || session.phase !== 'RECORDING') {
        throw new Error('Capturing requires an active session in the RECORDING phase.');
      }
      if (!session.storyboardId) throw new Error('Return to EXPLORING and submit a storyboard before recording.');
      const key = operationKey ?? `${kind}:${action}`;
      const cached = sessions().claimCapture(sessionId, key, kind, action);
      if (cached) return result({ artifactId: cached });
      const { recording, data: evidence } = await profile().run(action, kind, session.deadlineAt, mcpReq.signal);
      const data = artifactSchema.shape.data.parse({ ...evidence, storyboardId: session.storyboardId, recordingAttempt: session.recordingAttempt, operationKey: key });
      return result({ artifactId: sessions().saveArtifact(sessionId, action, data, {
        phase: 'RECORDING', source: 'capture', recordingAttempt: session.recordingAttempt, recording, operationKey: key,
      }) });
    });
  }
}
