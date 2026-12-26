import {experimentSchema,narrativeBeatSchema,experimentAssessmentSchema,assessExperiment} from './experiment.js';
import { automaticDirection, automaticShots } from './automatic-direction.js';
import { z } from 'zod';
import { cursorSampleSchema } from './browser-network.js';
import { shotCursorSchema, validateCursorTracks } from './presentation-cursor.js';
import { backendStageSchema, validateBackendStages } from './backend-scene.js';
import { backendTimelineSchema, buildBackendTimeline, backendCaptionFrame } from './backend-timeline.js';
import { cameraKeyframeSchema, directionSchema, layerSchema, validateKeyframeTimes, type DemoDirection } from './direction.js';
import { maxBrowserFrames, maxBrowserVideoMs } from './media.js';
import { explorationSchema, type Exploration } from './exploration.js';
import { storyboardSchema } from './storyboard.js';
import { browserShotDelay } from './video-timing.js';

const primitive = z.union([z.string(), z.number(), z.boolean()]);
const proof = z.object({
  passed: z.boolean(),
  observed: z.union([primitive, z.array(primitive.nullable())]).nullable(),
  artifactIds: z.array(z.uuid()),
});
const reportSchema = z.object({
  outcome: z.enum(['complete', 'partial']),
  scenes: z.array(z.object({ id: z.string(), verified: z.boolean(), checks: z.array(proof) })),
  experiment:experimentAssessmentSchema.optional(),
});

const rowSchema = z.object({ label: z.string(), value: z.string(), artifactIds: z.array(z.uuid()) });
const panelSchema = z.object({
  id: z.uuid(), source: z.enum(['http', 'terminal', 'docker', 'kafka', 'browser']),
  title: z.string(), detail: z.string(), body: z.string(), frameCount: z.number().int().min(0).max(maxBrowserFrames),
  recordingMs: z.number().int().min(1).max(maxBrowserVideoMs).optional(),
  stepTimes: z.array(z.object({ kind: z.enum(['click', 'fill', 'scroll']), startMs: z.number().nonnegative().optional(), actionMs: z.number().nonnegative(), readyMs: z.number().nonnegative(), x: z.number().min(0).max(1).optional(), y: z.number().min(0).max(1).optional() })).optional(),
  resultObservedMs: z.number().int().nonnegative().max(maxBrowserVideoMs).optional(),
  cursorMode: z.enum(['recorded','presentation']).optional(), cursorPath:z.array(cursorSampleSchema).max(4096).optional(), viewport:z.object({width:z.number().positive(),height:z.number().positive()}).optional(),
  observation: backendTimelineSchema.shape.observations.element.shape.data.optional(),
});
const shotInputSchema = z.strictObject({
  durationSeconds: z.number().int().min(1).max(120),
  checkIndexes: z.array(z.number().int().min(0).max(7)).min(1).max(8),
  captionCheckIndex: z.number().int().min(0).max(7).optional(),
  focusArtifactId: z.uuid().optional(),
  layout: z.enum(['evidence', 'spotlight', 'product', 'system']).optional(),
  title: z.string().min(1).max(100).optional(),
  subtitle: z.string().max(180).optional(),
  mediaStartSeconds: z.number().min(0).max(60).default(0),
  stage: backendStageSchema.optional(),
  cursor: shotCursorSchema.optional(), browserPhase:z.enum(['complete','action','result']).default('complete'),
  camera: z.array(cameraKeyframeSchema).min(1).max(32).optional(),
  layers: z.array(layerSchema).max(24).optional(),
  motion: z.enum(['cut', 'fade', 'slide', 'zoom', 'wipe']).default('fade'),
});
export const editPlanSchema = z.array(z.strictObject({
  sceneId: z.string(), shots: z.array(shotInputSchema).min(1).max(8),
})).max(12);
export const storySchema = z.strictObject({
  openingSeconds: z.number().int().min(2).max(6),
  closingSeconds: z.number().int().min(2).max(6),
  closingSceneId: z.string(), closingCheckIndex: z.number().int().min(0).max(7),
});
const shotSchema = shotInputSchema.extend({
  durationInFrames: z.number().int().positive(), caption: z.string(),
  artifactIds: z.array(z.uuid()),
});
const sceneSchema = z.object({
  beat: narrativeBeatSchema.optional(),
  id: z.string(), heading: z.string(), startFrame: z.number().int().nonnegative(),
  durationInFrames: z.number().int().positive(), rows: z.array(rowSchema).min(1).max(8),
  panels: z.array(panelSchema).optional(),
  shots: z.array(shotSchema).optional(),
});

export const compositionSchema = z.object({
  experiment: z.object({specification:experimentSchema,assessment:experimentAssessmentSchema}).optional(),
  revision: z.object({parentCompositionId:z.uuid(),instruction:z.string().min(1).max(2000),changes:z.array(z.json()).max(32)}).optional(),
  direction: directionSchema.optional(),
  backend: backendTimelineSchema.optional(),
  title: z.string(), outcome: reportSchema.shape.outcome, totalScenes: z.number().int().positive(),
  storyboardId: z.uuid(), verificationId: z.uuid(),
  explorationId: z.uuid().optional(),
  overview: explorationSchema.pick({ purpose: true, components: true, relationships: true }).extend({
    durationInFrames: z.number().int().positive(),
  }).optional(),
  opening: z.object({ purpose: z.string().optional(), durationInFrames: z.number().int().positive() }).optional(),
  closing: z.object({ caption: z.string(), value: z.string(), sceneId: z.string(), checkIndex: z.number().int().nonnegative(), durationInFrames: z.number().int().positive() }).optional(),
  fps: z.literal(24), width: z.literal(1280), height: z.literal(720),
  durationInFrames: z.number().int().positive(), scenes: z.array(sceneSchema).min(1),
});

export type DemoComposition = z.infer<typeof compositionSchema>;
const fps = 24;
const maxDurationSeconds = 120;
type CaptureArtifact = { id: string; data: Record<string, unknown> };

function observationCaption(row: z.infer<typeof rowSchema>, panels: z.infer<typeof panelSchema>[] = []) {
  if (row.artifactIds.length > 1) return `The matching identifier ${row.value} links these observations.`;
  const [action, field] = row.label.split(' · ');
  const name = action.replaceAll('-', ' ');
  const panel = panels.find((item) => row.artifactIds.includes(item.id));
  if (field === 'HTTP status') {
    if (row.value === '202') return 'Request accepted for processing (HTTP 202).';
    if (row.value === '200') return 'The API returned a successful response (HTTP 200).';
    return `The ${name} request returned HTTP ${row.value}.`;
  }
  if (field === 'Exit code') return `The ${name} command returned exit code ${row.value}.`;
  if (panel?.source === 'browser') return row.value.replace(/[.!?]+$/, '') + (/[!?]$/.test(row.value) ? row.value.at(-1) : '.');
  if (panel?.source === 'kafka') return field === 'event' ? `${row.value} recorded in Kafka.` : `Kafka recorded ${field} as ${row.value}.`;
  if (panel?.source === 'docker') {
    if (panel.observation?.kind === 'docker_events' && field === 'lastAction') return `Docker recorded ${row.value}.`;
    if (panel.detail.startsWith('Logs')) return `Worker reported ${row.value}.`;
    if (field === 'running') return row.value === 'true' ? 'The container is running.' : 'The container is not running.';
    return `Container ${field} is ${row.value}.`;
  }
  return `The ${name} capture reports ${field}: ${row.value}.`;
}

function planShots(sceneId: string, seconds: number, rows: z.infer<typeof rowSchema>[],
  panels: z.infer<typeof panelSchema>[], requested?: z.infer<typeof shotInputSchema>[]) {
  const indexes = rows.map((_, index) => index);
  const canSplit = panels.length > 1 && !panels.some((panel) => panel.source === 'browser') &&
    rows.length > 1 && seconds >= rows.length * 3;
  const defaults: z.infer<typeof shotInputSchema>[] = canSplit ? indexes.map((index) => ({
    durationSeconds: Math.floor(seconds / rows.length) + (index === 0 ? seconds % rows.length : 0),
    checkIndexes: [index], motion: index === 0 ? 'fade' : 'slide', mediaStartSeconds: 0, browserPhase: 'complete',
  })) : [{ durationSeconds: seconds, checkIndexes: indexes, motion: 'fade', mediaStartSeconds: 0, browserPhase: 'complete' }];
  const shots = requested ?? defaults;
  if (shots.reduce((sum, shot) => sum + shot.durationSeconds, 0) !== seconds ||
      indexes.some((index) => !shots.some((shot) => shot.checkIndexes.includes(index)))) {
    throw new Error(`Shots for ${sceneId} must cover every verified check and fill the scene duration.`);
  }
  return shots.map((shot) => {
    const selected = shot.checkIndexes.map((index) => rows[index]);
    if (selected.some((row) => !row)) throw new Error(`Unknown check index in scene ${sceneId}.`);
    const artifactIds = [...new Set(selected.flatMap((row) => row.artifactIds))];
    if (shot.focusArtifactId && !artifactIds.includes(shot.focusArtifactId)) {
      throw new Error(`Focus artifact must belong to a selected verified check in scene ${sceneId}.`);
    }
    const captionIndex = shot.captionCheckIndex ?? shot.checkIndexes[0];
    if (!shot.checkIndexes.includes(captionIndex)) throw new Error(`Caption check must be selected in scene ${sceneId}.`);
    const canSpotlight = artifactIds.length === 1 && !panels.some((panel) =>
      artifactIds.includes(panel.id) && panel.source === 'browser');
    if (shot.layout === 'spotlight' && !canSpotlight) throw new Error(`Spotlight requires one non-browser artifact in scene ${sceneId}.`);
    const layout = shot.stage ? 'system' : shot.layout ?? (canSpotlight ? 'spotlight' : 'evidence');
    validateKeyframeTimes(shot.camera, shot.durationSeconds);
    for (const layer of shot.layers ?? []) {
      validateKeyframeTimes(layer.keyframes, shot.durationSeconds);
      if (layer.startSeconds >= shot.durationSeconds || (layer.endSeconds !== undefined &&
          (layer.endSeconds <= layer.startSeconds || layer.endSeconds > shot.durationSeconds))) {
        throw new Error('Layer times must fit inside the shot.');
      }
      if (layer.type === 'media' && (!artifactIds.includes(layer.artifactId) || !panels.some(panel => panel.id === layer.artifactId && panel.source === 'browser'))) {
        throw new Error('Media layers must reference selected verified artifacts with browser media.');
      }
    }
    for (const panel of panels.filter(panel => panel.source === 'browser' && artifactIds.includes(panel.id))) {
      if (panel.recordingMs && shot.mediaStartSeconds * 1000 >= panel.recordingMs) throw new Error('Media trim begins after the recording ends.');
      if (shot.browserPhase!=='result' && shot.mediaStartSeconds * 1000 > (panel.stepTimes?.[0]?.startMs ?? panel.stepTimes?.[0]?.actionMs ?? panel.resultObservedMs ?? panel.recordingMs ?? 0)) throw new Error('Media trim must preserve the action before its result.');
    }
    if (layout === 'product' && !panels.some(panel => panel.source === 'browser' && artifactIds.includes(panel.id))) {
      throw new Error('Product layout requires recorded browser evidence.');
    }
    return { ...shot, layout, durationInFrames: shot.durationSeconds * fps, artifactIds,
      caption: observationCaption(rows[captionIndex], panels) };
  });
}

function evidencePanel({ id, data }: CaptureArtifact): z.infer<typeof panelSchema> | null {
  const capture = z.object({ kind: z.string(), action: z.string(), path: z.string().optional(),
    request: z.object({ method: z.string(), path: z.string() }).optional(), status: z.number().optional(),
    exitCode: z.number().optional(), frameCount: panelSchema.shape.frameCount.default(0), recordingMs: panelSchema.shape.recordingMs, cursorMode: panelSchema.shape.cursorMode, cursorPath:panelSchema.shape.cursorPath, viewport:panelSchema.shape.viewport, stepTimes: panelSchema.shape.stepTimes, resultObservedMs: panelSchema.shape.resultObservedMs,
    container: z.string().optional(), stream: z.string().nullish(), topic: z.string().optional(),
    partition: z.number().nullish(), offset: z.string().nullish(),
    events: z.array(z.object({ action: z.string(), timestampSeconds: z.number() })).optional(),
    body: z.record(z.string(), primitive).nullish(), stdout: z.record(z.string(), primitive).nullish(),
    fields: z.record(z.string(), primitive.nullable()).nullish(),
  }).parse(data);
  const json = (value: unknown) => value == null ? '' : JSON.stringify(value, null, 2);
  const observation = data.kind === 'browser' ? undefined : backendTimelineSchema.shape.observations.element.shape.data.parse(data);
  const panel = { id, title: capture.action, detail: '', body: '', frameCount: 0, observation };
  switch (capture.kind) {
    case 'browser': return { ...panel, source: 'browser', title: capture.path ?? capture.action,
      detail: 'Playwright capture', body: json(capture.fields), frameCount: capture.frameCount, recordingMs: capture.recordingMs, resultObservedMs: capture.resultObservedMs, stepTimes: capture.stepTimes, cursorMode:capture.cursorMode,cursorPath:capture.cursorPath,viewport:capture.viewport };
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
  architecture?: Exploration, captures: CaptureArtifact[] = [], editPlan?: z.infer<typeof editPlanSchema>, story?: z.infer<typeof storySchema>, direction?: DemoDirection): DemoComposition {
  const storyboard = storyboardSchema.parse(plan);
  const report = reportSchema.parse(evidence);
  const assessment = storyboard.experiment ? assessExperiment(storyboard.experiment,report.scenes) : undefined;
  const automatic = direction === undefined;
  if (automatic) direction = { ...automaticDirection(captures, new Set(report.scenes.filter(s=>s.verified).flatMap(s=>s.checks.flatMap(c=>c.artifactIds)))), showArchitecture: Boolean(architecture) };
  const scenes: DemoComposition['scenes'] = [];
  const captured = new Map(captures.map((artifact) => [artifact.id, artifact]));
  const edits = new Map(editPlan?.map((edit) => [edit.sceneId, edit.shots]));
  if (edits.size !== (editPlan?.length ?? 0) || [...edits.keys()].some((id) => !report.scenes.some((scene) => scene.id === id && scene.verified))) {
    throw new Error('Edit plans must reference unique verified scenes.');
  }
  if (Boolean(storyboard.explorationId) !== Boolean(architecture)) {
    throw new Error('Whole-project compositions require their submitted architecture overview.');
  }
  const overview = architecture && (!direction || direction.showArchitecture) ? {
    purpose: architecture.purpose, components: architecture.components, relationships: architecture.relationships,
    durationInFrames: architecture.overviewSeconds * fps,
  } : undefined;
  const opening = story && { purpose: architecture?.purpose, durationInFrames: story.openingSeconds * fps };
  let startFrame = (opening?.durationInFrames ?? 0) + (overview?.durationInFrames ?? 0);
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
    const panels = [...new Set(rows.flatMap((row) => row.artifactIds))].flatMap((id) => {
      const artifact = captured.get(id);
      const panel = artifact && evidencePanel(artifact);
      return panel ? [panel] : [];
    });
    const recordedSeconds = Math.max(0, ...panels.filter(panel => panel.source === 'browser').map(panel => (panel.recordingMs ?? 0) / 1000));
    const requestedShots = edits.get(scene.id);
    const fitRecording = direction && ['product', 'system'].includes(direction.style) && direction.fitRecordedDuration && recordedSeconds > 0;
    let seconds = scene.durationSeconds;
    if (direction?.allowShorterScenes || fitRecording) {
      if (requestedShots) seconds = requestedShots.reduce((total, shot) => total + shot.durationSeconds, 0);
      else if (fitRecording) seconds = Math.min(scene.durationSeconds, Math.ceil(recordedSeconds + 0.4));
    }
    if (seconds > scene.durationSeconds) throw new Error('Directed shots exceed the planned scene budget.');
    const durationInFrames = seconds * fps;
    const systemDefault = direction?.style === 'system' && panels.some(panel => panel.source !== 'browser')
      ? [{ durationSeconds: seconds, checkIndexes: rows.map((_, index) => index), motion: 'fade' as const, mediaStartSeconds: 0, browserPhase: 'complete' as const, layout: 'system' as const }] : undefined;
    const defaults = automatic && !requestedShots ? automaticShots(seconds, rows, panels).map(shot=>({...shot,title:scene.title,...(scene.beat&&{subtitle:scene.beat.purpose})})) : undefined;
    const shots = planShots(scene.id, seconds, rows, panels, requestedShots ?? defaults ?? systemDefault);
    scenes.push({ ...(scene.beat&&{beat:scene.beat}), id: scene.id, heading: scene.title, startFrame, durationInFrames, rows, panels, shots });
    startFrame += durationInFrames;
  }
  const closingScene = story && scenes.find((scene) => scene.id === story.closingSceneId);
  const closingRow = story && closingScene?.rows[story.closingCheckIndex];
  if (story && !closingRow) throw new Error('Closing takeaway must reference a verified scene check.');
  const closing = story && closingRow && { caption: storyboard.experiment && assessment ? `Experiment criteria: ${assessment.criteria.filter(c=>c.status==='supported').length} of ${assessment.criteria.length} supported. See the evidence and limitations.` : observationCaption(closingRow, closingScene?.panels), value: closingRow.value,
    sceneId: story.closingSceneId, checkIndex: story.closingCheckIndex, durationInFrames: story.closingSeconds * fps };
  const totalFrames = startFrame + (closing?.durationInFrames ?? 0);
  if (architecture && totalFrames > architecture.durationSeconds * fps) {
    throw new Error('Opening, overview, runtime scenes and closing exceed the requested project duration.');
  }
  if (!scenes.length || totalFrames > fps * maxDurationSeconds) {
    throw new Error('A local export requires verified scenes totaling between 1 and 120 seconds.');
  }
  const composition = compositionSchema.parse({ ...(storyboard.experiment&&assessment&&{experiment:{specification:storyboard.experiment,assessment}}), direction, title: storyboard.title, outcome: report.outcome, explorationId: storyboard.explorationId, overview,
    opening, closing, totalScenes: storyboard.scenes.length, storyboardId, verificationId, fps, width: 1280, height: 720,
    durationInFrames: totalFrames, scenes });
  if (direction?.style === 'system' || scenes.some(scene => scene.shots?.some(shot => shot.layout === 'system' || shot.stage))) {
    let system = direction?.system;
    if(system?.appearance==='inherit' && direction) {
      const hex=(v:string)=>(v.length===4||v.length===5)?'#'+[...v.slice(1,4)].map(c=>c+c).join(''):v.slice(0,7);
      system={...system,palette:{background:hex(direction.theme.background),surface:hex(direction.theme.surface),foreground:hex(direction.theme.foreground),muted:hex(direction.theme.muted),api:hex(direction.theme.accent),kafka:hex(direction.theme.accent),docker:hex(direction.theme.accent),terminal:hex(direction.theme.muted)}};
    }
    composition.backend = buildBackendTimeline(composition, storyboard, captures, system);
  }
  validateBackendStages(composition);
  validateCursorTracks(composition);
  validateBrowserPhases(composition);
  return composition;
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
  const opening = composition.opening ? ['1', `00:00:00,000 --> ${timestamp(composition.opening.durationInFrames, composition.fps)}`,
    ...(composition.outcome === 'partial' ? [partialLabel] : []), (composition.direction?.openingTitle ?? composition.title), ...((composition.direction?.openingDetail ?? composition.opening.purpose) ? [composition.direction?.openingDetail ?? composition.opening.purpose] : [])].join('\n') : null;
  const overviewStart = composition.opening?.durationInFrames ?? 0;
  const introduction = composition.overview ? [
    opening ? '2' : '1', `${timestamp(overviewStart, composition.fps)} --> ${timestamp(overviewStart + composition.overview.durationInFrames, composition.fps)}`,
    ...(composition.outcome === 'partial' && !opening ? [partialLabel] : []),
    `Architecture inferred from repository analysis. ${composition.overview.purpose}`.replace(/\s+/g, ' '),
  ].join('\n') : null;
  let cue = 1 + Number(Boolean(opening)) + Number(Boolean(introduction));
  const scenes = composition.scenes.flatMap((scene) => {
    let frame = scene.startFrame;
    const shots = scene.shots ?? [{ durationInFrames: scene.durationInFrames,
      caption: scene.rows.map(({ label, value }) => `${label}: ${value}`).join('\n') }];
    return shots.flatMap((shot) => {
      const start = timestamp(frame, composition.fps);
      const delay = 'artifactIds' in shot ? Math.min(shot.durationInFrames, Math.max(browserShotDelay(scene, shot, composition.fps),
        composition.backend && (composition.direction?.style === 'system' || shot.layout === 'system') ? backendCaptionFrame(composition.backend, scene, shot) - frame : 0)) : 0;
      const delayedStart = timestamp(frame + delay, composition.fps);
      frame += shot.durationInFrames;
      const end = timestamp(frame, composition.fps);
      const lines = [shot.caption.replace(/\s+/g, ' ').trim()];
      const firstPartial = cue === 1 && composition.outcome === 'partial';
      if (firstPartial && !delay) lines.unshift(partialLabel);
      if (!delay) return [[`${cue++}`, `${start} --> ${end}`, ...lines].join('\n')];
      const playback = [`${cue++}`, `${start} --> ${delayedStart}`, ...(firstPartial ? [partialLabel] : []), composition.direction?.style === 'product' || composition.direction?.style === 'system' ? ('subtitle' in shot && shot.subtitle || scene.heading) : 'Recorded browser interaction.'].join('\n');
      return delay < shot.durationInFrames ? [playback, [`${cue++}`, `${delayedStart} --> ${end}`, ...lines].join('\n')] : [playback];
    });
  });
  const closing = composition.closing ? [`${cue}`, `${timestamp(composition.durationInFrames - composition.closing.durationInFrames, composition.fps)} --> ${timestamp(composition.durationInFrames, composition.fps)}`, ...(composition.direction?.closingTitle ? [composition.direction.closingTitle] : []), composition.closing.caption].join('\n') : null;
  return [opening, introduction, ...scenes, closing].filter(Boolean).join('\n\n') + '\n';
}

function validateBrowserPhases(composition: DemoComposition) {
  const pending = new Map<string, { endSeconds: number }>();
  for (const scene of composition.scenes) {
    for (const shot of scene.shots ?? []) {
      if (shot.browserPhase === 'complete') continue;
      const panels = scene.panels?.filter(panel => panel.source === 'browser' && shot.artifactIds.includes(panel.id)) ?? [];
      if (!panels.length) throw new Error('Browser phases require recorded browser evidence.');
      for (const panel of panels) {
        const endSeconds = shot.mediaStartSeconds + shot.durationSeconds;
        if (shot.browserPhase === 'action') {
          if (pending.has(panel.id)) throw new Error('A browser recording already has an unmatched action cutaway.');
          const triggerSeconds = (panel.stepTimes?.[0]?.actionMs ?? 0) / 1000;
          if (shot.mediaStartSeconds > triggerSeconds || endSeconds < triggerSeconds) {
            throw new Error('An action cutaway must show the triggering action and have a later result.');
          }
          pending.set(panel.id, { endSeconds });
        } else {
          const action = pending.get(panel.id);
          if (!action || Math.abs(shot.mediaStartSeconds - action.endSeconds) > 1 / composition.fps + 1e-9 ||
              endSeconds * 1000 < (panel.resultObservedMs ?? panel.recordingMs ?? 0)) {
            throw new Error('A result return must continue an earlier action and show its recorded result.');
          }
          pending.delete(panel.id);
        }
      }
    }
  }
  if (pending.size) throw new Error('An action cutaway must show the triggering action and have a later result.');
}
