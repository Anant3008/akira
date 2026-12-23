import { z } from 'zod';
import { actionNameSchema, captureKindSchema } from './capture.js';
import type { storyboardSchema } from './storyboard.js';

const shortText = z.string().trim().min(1).max(120);
const citations = z.array(z.string().min(1).max(240)).min(1).max(4);
const actionRef = z.strictObject({ kind: captureKindSchema, name: actionNameSchema });
const distinctIds = (items: { id: string }[]) => new Set(items.map(({ id }) => id)).size === items.length;

export const explorationSchema = z.strictObject({
  purpose: z.string().trim().min(1).max(300),
  audience: shortText,
  durationSeconds: z.number().int().min(6).max(120),
  overviewSeconds: z.number().int().min(5).max(25),
  components: z.array(z.strictObject({ id: actionNameSchema, label: shortText, files: citations }))
    .min(1).max(12).refine(distinctIds, 'Component IDs must be unique.'),
  relationships: z.array(z.strictObject({ from: actionNameSchema, to: actionNameSchema, label: shortText, files: citations })).max(10),
  workflows: z.array(z.strictObject({ id: actionNameSchema, label: shortText, reason: shortText,
    actions: z.array(actionRef).max(12) })).min(1).max(12).refine(distinctIds, 'Workflow IDs must be unique.'),
  selectedWorkflowIds: z.array(actionNameSchema).max(8).refine((ids) => new Set(ids).size === ids.length, 'Select each workflow once.'),
});

export type Exploration = z.infer<typeof explorationSchema>;
export const explorationArtifactSchema = z.strictObject({ repositoryId: z.uuid(), exploration: explorationSchema });

export function validateExploration(exploration: Exploration, repositoryFiles: string[], available: z.infer<typeof actionRef>[]) {
  const files = new Set(repositoryFiles);
  const components = new Set(exploration.components.map(({ id }) => id));
  const workflowIds = new Set(exploration.workflows.map(({ id }) => id));
  for (const relation of exploration.relationships) {
    if (relation.from === relation.to || !components.has(relation.from) || !components.has(relation.to)) {
      throw new Error('Relationships must reference two distinct listed components.');
    }
  }
  for (const { files: cited } of [...exploration.components, ...exploration.relationships]) {
    if (cited.some((file) => !files.has(file))) throw new Error('Citations must use paths found in the repository inventory.');
  }
  for (const id of exploration.selectedWorkflowIds) {
    if (!workflowIds.has(id)) throw new Error('A selected workflow is missing from the candidate list.');
    const selected = exploration.workflows.find((workflow) => workflow.id === id)!;
    if (!selected.actions.length || selected.actions.some((action) => (
      !available.some((item) => item.kind === action.kind && item.name === action.name)
    ))) throw new Error('Selected workflows must reference configured capture actions.');
  }
  if (exploration.overviewSeconds >= exploration.durationSeconds) {
    throw new Error('Leave time for runtime scenes after the architecture overview.');
  }
}

export function validateProjectStoryboard(plan: z.infer<typeof storyboardSchema>, exploration: Exploration) {
  const selected = new Set(exploration.selectedWorkflowIds);
  if (selected.size === 0) throw new Error('A whole-project storyboard needs at least one capturable workflow.');
  let seconds = exploration.overviewSeconds;
  for (const scene of plan.scenes) {
    const workflow = exploration.workflows.find(({ id }) => id === scene.workflowId && selected.has(id));
    if (!workflow) throw new Error('Each runtime scene must name a selected workflow ID.');
    const references = scene.checks.flatMap<{ kind: z.infer<typeof captureKindSchema>; action: string }>(
      (check) => check.type === 'value' ? [check] : [check.left, check.right],
    );
    if (references.some((ref) => !workflow.actions.some(({ kind, name }) => kind === ref.kind && name === ref.action))) {
      throw new Error('Scene checks must use capture actions defined for their workflow.');
    }
    seconds += scene.durationSeconds;
  }
  if (exploration.selectedWorkflowIds.some((id) => !plan.scenes.some((scene) => scene.workflowId === id))) {
    throw new Error('Every selected workflow must have a scene.');
  }
  if (seconds > exploration.durationSeconds) throw new Error('The overview and runtime scenes exceed the requested duration.');
}
