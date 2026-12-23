import { z } from 'zod';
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
const sceneSchema = z.object({
  id: z.string(), heading: z.string(), startFrame: z.number().int().nonnegative(),
  durationInFrames: z.number().int().positive(), rows: z.array(rowSchema).min(1).max(8),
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

export function verificationEvidenceIds(evidence: unknown): string[] {
  return Array.from(new Set(reportSchema.parse(evidence).scenes.flatMap((scene) => (
    scene.checks.flatMap((check) => check.artifactIds)
  ))));
}

export function composeDemo(storyboardId: string, verificationId: string, plan: unknown, evidence: unknown,
  architecture?: Exploration): DemoComposition {
  const storyboard = storyboardSchema.parse(plan);
  const report = reportSchema.parse(evidence);
  const scenes: DemoComposition['scenes'] = [];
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
    scenes.push({ id: scene.id, heading: 'Verified observations', startFrame, durationInFrames, rows });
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
