import { z } from 'zod';
import { maxBrowserFrames, maxBrowserVideoMs } from './media.js';
import { explorationSchema, type Exploration } from './exploration.js';
import { storyboardSchema } from './storyboard.js';

const primitive = z.union([z.string(), z.number(), z.boolean()]);
const proof = z.object({
  passed: z.boolean(),
  observed: z.union([primitive, z.array(primitive.nullable())]).nullable(),
  artifactIds: z.array(z.uuid()),
});
const reportSchema = z.object({
  outcome: z.enum(['complete', 'partial']),
  scenes: z.array(z.object({ id: z.string(), verified: z.boolean(), checks: z.array(proof) })),
});

const rowSchema = z.object({ label: z.string(), value: z.string(), artifactIds: z.array(z.uuid()) });
const panelSchema = z.object({
  id: z.uuid(), source: z.enum(['http', 'terminal', 'docker', 'kafka', 'browser']),
  title: z.string(), detail: z.string(), body: z.string(), frameCount: z.number().int().min(0).max(maxBrowserFrames),
  recordingMs: z.number().int().min(1).max(maxBrowserVideoMs).optional(),
});
const sceneSchema = z.object({
  id: z.string(), heading: z.string(), startFrame: z.number().int().nonnegative(),
  durationInFrames: z.number().int().positive(), rows: z.array(rowSchema).min(1).max(8),
  panels: z.array(panelSchema).optional(),
});

export const compositionSchema = z.object({
  title: z.string(), outcome: reportSchema.shape.outcome, totalScenes: z.number().int().positive(),
  storyboardId: z.uuid(), verificationId: z.uuid(),
  explorationId: z.uuid().optional(),
  overview: explorationSchema.pick({ purpose: true, components: true, relationships: true }).extend({
    durationInFrames: z.number().int().positive(),
  }).optional(),
  fps: z.literal(24), width: z.literal(1280), height: z.literal(720),
  durationInFrames: z.number().int().positive(), scenes: z.array(sceneSchema).min(1),
});

export type DemoComposition = z.infer<typeof compositionSchema>;
const fps = 24;
const maxDurationSeconds = 120;
type CaptureArtifact = { id: string; data: Record<string, unknown> };

function evidencePanel({ id, data }: CaptureArtifact): z.infer<typeof panelSchema> | null {
  const capture = z.object({ kind: z.string(), action: z.string(), path: z.string().optional(),
    request: z.object({ method: z.string(), path: z.string() }).optional(), status: z.number().optional(),
    exitCode: z.number().optional(), frameCount: panelSchema.shape.frameCount.default(0), recordingMs: panelSchema.shape.recordingMs,
    container: z.string().optional(), stream: z.string().nullish(), topic: z.string().optional(),
    partition: z.number().nullish(), offset: z.string().nullish(),
    events: z.array(z.object({ action: z.string(), timestampSeconds: z.number() })).optional(),
    body: z.record(z.string(), primitive).nullish(), stdout: z.record(z.string(), primitive).nullish(),
    fields: z.record(z.string(), primitive.nullable()).nullish(),
  }).parse(data);
  const json = (value: unknown) => value == null ? '' : JSON.stringify(value, null, 2);
  const panel = { id, title: capture.action, detail: '', body: '', frameCount: 0 };
  switch (capture.kind) {
    case 'browser': return { ...panel, source: 'browser', title: capture.path ?? capture.action,
      detail: 'Playwright capture', body: json(capture.fields), frameCount: capture.frameCount, recordingMs: capture.recordingMs };
    case 'http': return { ...panel, source: 'http',
      title: capture.request ? `${capture.request.method} ${capture.request.path}` : capture.action,
      detail: capture.status === undefined ? '' : `HTTP ${capture.status}`, body: json(capture.body) };
    case 'terminal': return { ...panel, source: 'terminal', detail: `Exit ${capture.exitCode ?? 'unknown'}`, body: json(capture.stdout) };
    case 'kafka': return { ...panel, source: 'kafka', title: capture.topic ?? capture.action,
      detail: capture.offset == null ? '' : `Partition ${capture.partition} · Offset ${capture.offset}`, body: json(capture.fields) };
    case 'docker_logs': return { ...panel, source: 'docker', title: capture.container ?? capture.action,
      detail: capture.stream ? `Logs · ${capture.stream}` : 'Logs', body: json(capture.fields) };
    case 'docker_inspect': return { ...panel, source: 'docker', title: capture.container ?? capture.action,
      detail: 'Container state', body: json(capture.fields) };
    case 'docker_events': return { ...panel, source: 'docker', title: capture.container ?? capture.action,
      detail: 'Lifecycle events', body: capture.events?.map((event) =>
        `${new Date(event.timestampSeconds * 1000).toISOString()}  ${event.action}`).join('\n') ?? '' };
    default: return null;
  }
}

export function verificationEvidenceIds(evidence: unknown): string[] {
  return Array.from(new Set(reportSchema.parse(evidence).scenes.flatMap((scene) => (
    scene.checks.flatMap((check) => check.artifactIds)
  ))));
}

export function composeDemo(storyboardId: string, verificationId: string, plan: unknown, evidence: unknown,
  architecture?: Exploration, captures: CaptureArtifact[] = []): DemoComposition {
  const storyboard = storyboardSchema.parse(plan);
  const report = reportSchema.parse(evidence);
  const scenes: DemoComposition['scenes'] = [];
  const captured = new Map(captures.map((artifact) => [artifact.id, artifact]));
  if (Boolean(storyboard.explorationId) !== Boolean(architecture)) {
    throw new Error('Whole-project compositions require their submitted architecture overview.');
  }
  const overview = architecture && {
    purpose: architecture.purpose, components: architecture.components, relationships: architecture.relationships,
    durationInFrames: architecture.overviewSeconds * fps,
  };
  let startFrame = overview?.durationInFrames ?? 0;
  for (const scene of storyboard.scenes) {
    const verified = report.scenes.find(({ id }) => id === scene.id);
    if (!verified?.verified) continue;
    if (verified.checks.length !== scene.checks.length || verified.checks.some(({ passed }) => !passed)) {
      throw new Error('The verification report does not cover every planned check in a verified scene.');
    }
    const rows = scene.checks.map((check, index) => {
      const { observed, artifactIds } = verified.checks[index];
      if (check.type === 'shared_identifier') {
        return { label: `${check.left.action} ↔ ${check.right.action} · Shared identifier`,
          value: String(Array.isArray(observed) ? observed[0] : observed), artifactIds };
      }
      const field = check.field ?? (check.kind === 'http' ? 'HTTP status' : 'Exit code');
      return { label: `${check.action} · ${field}`, value: String(observed), artifactIds };
    });
    const durationInFrames = scene.durationSeconds * fps;
    const panels = [...new Set(rows.flatMap((row) => row.artifactIds))].flatMap((id) => {
      const artifact = captured.get(id);
      const panel = artifact && evidencePanel(artifact);
      return panel ? [panel] : [];
    });
    scenes.push({ id: scene.id, heading: 'Verified observations', startFrame, durationInFrames, rows, panels });
    startFrame += durationInFrames;
  }
  if (!scenes.length || startFrame > fps * maxDurationSeconds) {
    throw new Error('A local export requires verified scenes totaling between 1 and 120 seconds.');
  }
  return compositionSchema.parse({ title: storyboard.title, outcome: report.outcome, explorationId: storyboard.explorationId, overview,
    totalScenes: storyboard.scenes.length, storyboardId, verificationId, fps, width: 1280, height: 720,
    durationInFrames: startFrame, scenes });
}

function timestamp(frame: number, fps: number): string {
  const milliseconds = Math.round(frame * 1000 / fps);
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor(milliseconds / 60_000) % 60;
  const seconds = Math.floor(milliseconds / 1000) % 60;
  return [hours, minutes, seconds].map((part) => `${part}`.padStart(2, '0')).join(':') +
    `,${`${milliseconds % 1000}`.padStart(3, '0')}`;
}

export function captions(composition: DemoComposition): string {
  const partialLabel = `Partial demo. ${composition.scenes.length} of ${composition.totalScenes} scenes verified.`;
  const introduction = composition.overview ? [
    '1', `00:00:00,000 --> ${timestamp(composition.overview.durationInFrames, composition.fps)}`,
    ...(composition.outcome === 'partial' ? [partialLabel] : []),
    `Architecture inferred from repository analysis. ${composition.overview.purpose}`.replace(/\s+/g, ' '),
  ].join('\n') : null;
  const scenes = composition.scenes.map((scene, index) => {
    const start = timestamp(scene.startFrame, composition.fps);
    const end = timestamp(scene.startFrame + scene.durationInFrames, composition.fps);
    const lines = scene.rows.map(({ label, value }) => `${label}: ${value}`.replace(/\s+/g, ' ').trim());
    if (index === 0 && !introduction && composition.outcome === 'partial') {
      lines.unshift(partialLabel);
    }
    return [`${index + (introduction ? 2 : 1)}`, `${start} --> ${end}`, ...lines].join('\n');
  });
  return [introduction, ...scenes].filter(Boolean).join('\n\n') + '\n';
}
