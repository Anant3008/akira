import {experimentSchema,narrativeBeatSchema,validateExperiment,assessExperiment} from './experiment.js';
import { z } from 'zod';
import { actionNameSchema, captureKindSchema as kind } from './capture.js';

const scalar = z.union([z.string().max(500), z.number(), z.boolean()]);
const action = z.strictObject({ kind, action: actionNameSchema });
const identifier = action.extend({ field: z.string().min(1).max(100) });

const checkSchema = z.discriminatedUnion('type', [
  action.extend({
    type: z.literal('value'),
    field: z.string().min(1).max(100).optional(),
    equals: scalar,
  }).refine((check) => check.kind === 'http' || check.kind === 'terminal' || check.field !== undefined, {
    message: 'This capture kind needs a field name for a value check.',
  }),
  z.strictObject({
    type: z.literal('shared_identifier'),
    left: identifier,
    right: identifier,
  }).refine(({ left, right }) => left.kind !== right.kind || left.action !== right.action, {
    message: 'A shared identifier must link two distinct capture actions.',
  }),
]);

export const storyboardSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  explorationId: z.uuid().optional(),
  experiment: experimentSchema.optional(),
  scenes: z.array(z.strictObject({
    id: actionNameSchema,
    workflowId: actionNameSchema.optional(),
    title: z.string().trim().min(1).max(120),
    durationSeconds: z.number().int().min(1).max(600),
    beat: narrativeBeatSchema.optional(),
    checks: z.array(checkSchema).min(1).max(8),
  })).min(1).max(12).refine((scenes) => new Set(scenes.map((scene) => scene.id)).size === scenes.length, {
    message: 'Scene IDs must be unique.',
  }),
}).superRefine(validateExperiment);

type Storyboard = z.infer<typeof storyboardSchema>;

const captureSchema = z.object({
  kind,
  action: actionNameSchema,
  identifiers: z.record(z.string(), z.union([z.string(), z.number()])),
  status: z.number().int().optional(),
  exitCode: z.number().int().optional(),
  body: z.record(z.string(), scalar).nullish(),
  stdout: z.record(z.string(), scalar).nullish(),
  fields: z.record(z.string(), scalar.nullable()).nullish(),
});

type Capture = { id: string; data: z.infer<typeof captureSchema> };
type Action = z.infer<typeof action>;
type Check = z.infer<typeof checkSchema>;

function actionKey(action: Action): string {
  return `${action.kind}:${action.action}`;
}

function checkResult(check: Check, captures: Map<string, Capture>) {
  if (check.type === 'value') {
    const capture = captures.get(actionKey(check));
    if (!capture) return { passed: false, artifactIds: [], observed: null,
      reason: `Missing capture for ${actionKey(check)}.` };
    const { status, exitCode, body, stdout, fields: captureFields } = capture.data;
    const fields = check.kind === 'http' ? body : check.kind === 'terminal' ? stdout : captureFields;
    const observed = check.field === undefined ? (check.kind === 'http' ? status : exitCode)
      : fields && Object.hasOwn(fields, check.field) ? fields[check.field] : undefined;
    const passed = observed === check.equals;
    return { passed, artifactIds: [capture.id], observed: observed ?? null,
      reason: passed ? null : 'The expected value was missing or differed from the capture.' };
  }

  const left = captures.get(actionKey(check.left));
  const right = captures.get(actionKey(check.right));
  if (!left || !right) {
    return { passed: false, artifactIds: [left?.id, right?.id].filter((id) => id !== undefined), observed: null,
      reason: 'Both capture artifacts are required to verify a shared identifier.' };
  }
  const a = left.data.identifiers;
  const b = right.data.identifiers;
  const observed = Object.hasOwn(a, check.left.field) ? a[check.left.field] : undefined;
  const other = Object.hasOwn(b, check.right.field) ? b[check.right.field] : undefined;
  const passed = observed !== undefined && observed === other;
  return { passed, artifactIds: [left.id, right.id], observed: [observed ?? null, other ?? null],
    reason: passed ? null : 'The operator-approved identifiers were missing or differed.' };
}

export function verifyStoryboard(storyboard: Storyboard, artifacts: { id: string; data: unknown }[]) {
  const captures = new Map<string, Capture>();
  for (const artifact of artifacts) {
    const data = captureSchema.parse(artifact.data);
    const key = actionKey(data);
    if (captures.has(key)) throw new Error(`Select only one capture artifact for ${key}.`);
    captures.set(key, { id: artifact.id, data });
  }

  const scenes = storyboard.scenes.map((scene) => {
    const checks = scene.checks.map((check) => checkResult(check, captures));
    return { id: scene.id, verified: checks.every((check) => check.passed), checks };
  });
  const verifiedCount = scenes.filter((scene) => scene.verified).length;
  const outcome = verifiedCount === scenes.length ? 'complete' : verifiedCount > 0 ? 'partial' : 'blocked';
  const recovery = outcome === 'complete' ? null
    : 'Inspect the failed checks and return to RECORDING to recapture missing or mismatched observations.';
  return { outcome, scenes, recovery, ...(storyboard.experiment && {experiment:assessExperiment(storyboard.experiment,scenes)}) };
}
