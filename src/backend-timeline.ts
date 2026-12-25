import { z } from 'zod';
import type { DemoComposition } from './composition.js';
import type { storyboardSchema } from './storyboard.js';

const value = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const color = z.string().regex(/^#[\da-fA-F]{6}$/);
export const systemOptionsSchema = z.strictObject({
  appearance: z.enum(['independent','inherit']).default('independent'),
  services: z.array(z.strictObject({ id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/), label: z.string().min(1).max(80),
    actions: z.array(z.string().min(1).max(64)).min(1).max(32),
  })).max(12).default([]),
  palette: z.strictObject({ background: color.default('#0c1424'), surface: color.default('#142239'),
    foreground: color.default('#eff5ff'), muted: color.default('#8fa5c2'),
    api: color.default('#63cef5'), kafka: color.default('#edbd79'), docker: color.default('#bca8f5'),
    terminal: color.default('#9ad4ae'),
  }).prefault({}),
});

export const backendObservationSchema = z.object({
  kind: z.enum(['http', 'kafka', 'docker_inspect', 'docker_logs', 'docker_events', 'terminal']),
  action: z.string(), startedAt: z.string().optional(), durationMs: z.number().nonnegative().optional(),
  request: z.object({ method: z.string(), path: z.string() }).optional(), status: z.number().optional(),
  container: z.string().optional(), topic: z.string().optional(), partition: z.number().int().nullish(),
  offset: z.string().nullish(), timestamp: z.string().nullish(), exitCode: z.number().optional(),
  stream: z.string().nullish(), fields: z.record(z.string(), value).nullish(),
  body: z.record(z.string(), value).nullish(), stdout: z.record(z.string(), value).nullish(),
  identifiers: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  events: z.array(z.object({ action: z.string(), timestampSeconds: z.number() })).max(256).optional(),
});
const nodeSchema = z.object({ id: z.string(), label: z.string(), source: z.enum(['http', 'kafka', 'docker', 'terminal']),
  artifactIds: z.array(z.uuid()),
});
const eventSchema = z.object({ id: z.string(), artifactId: z.uuid(), nodeId: z.string(), sceneId: z.string(),
  type: z.enum(['request', 'response', 'record', 'state', 'log', 'lifecycle', 'output']),
  frame: z.number().int().nonnegative(), endFrame: z.number().int().positive(),
  sourceTime: z.string().optional(), observedAt: z.string().optional(),
  lifecycleAction: z.string().optional(), lifecycleIndex: z.number().int().nonnegative().optional(),
});
export const backendTimelineSchema = z.object({
  timing: z.literal('editorial'), options: systemOptionsSchema,
  nodes: z.array(nodeSchema).min(1).max(12), events: z.array(eventSchema).max(512),
  observations: z.array(z.object({ artifactId: z.uuid(), data: backendObservationSchema })),
  links: z.array(z.object({ from: z.string(), to: z.string(), artifactIds: z.tuple([z.uuid(), z.uuid()]),
    sceneId: z.string(), checkIndex: z.number().int().nonnegative(), frame: z.number().int().nonnegative(),
    field: z.string(), value: z.union([z.string(), z.number()]),
  })).max(96),
});
export type BackendTimeline = z.infer<typeof backendTimelineSchema>;
type Observation = z.infer<typeof backendObservationSchema>;

export function backendCaptionFrame(timeline: BackendTimeline, scene: DemoComposition['scenes'][number],
  shot: NonNullable<DemoComposition['scenes'][number]['shots']>[number]): number {
  const row = scene.rows[shot.captionCheckIndex ?? shot.checkIndexes[0]];
  return Math.max(0, ...timeline.events.filter(event => row?.artifactIds.includes(event.artifactId) && event.type !== 'request').map(event => event.frame));
}

function sourceFor(kind: Observation['kind']): z.infer<typeof nodeSchema>['source'] {
  return kind.startsWith('docker') ? 'docker' : kind as 'http' | 'kafka' | 'terminal';
}

// Replay frames are editorial positions. Source timestamps are retained separately.
export function buildBackendTimeline(composition: DemoComposition, storyboard: z.infer<typeof storyboardSchema>,
  captures: { id: string; data: Record<string, unknown> }[], requested: z.input<typeof systemOptionsSchema> = {}): BackendTimeline {
  const options = systemOptionsSchema.parse(requested);
  const used = new Set(composition.scenes.flatMap(scene => scene.rows.flatMap(row => row.artifactIds)));
  const observations = captures.filter(c => used.has(c.id) && c.data.kind !== 'browser').map(c => ({
    artifactId: c.id, data: backendObservationSchema.parse(c.data),
  }));
  const assigned = new Map<string, string>();
  for (const service of options.services) for (const action of service.actions) {
    if (assigned.has(action)) throw new Error('Each backend action may belong to only one service.');
    assigned.set(action, service.id);
  }
  if (new Set(options.services.map(s => s.id)).size !== options.services.length) throw new Error('Service IDs must be unique.');
  const nodes: BackendTimeline['nodes'] = [];
  const nodeForArtifact = new Map<string, string>();
  for (const observation of observations) {
    const { data, artifactId } = observation;
    const source = sourceFor(data.kind);
    const configured = options.services.find(s => s.id === assigned.get(data.action));
    const identity = configured ? `service-${configured.id}` : `${source}-${data.container ?? data.topic ?? data.action}`;
    let node = nodes.find(n => n.id === identity);
    if (node && node.source !== source) throw new Error('A service cannot combine different backend source types.');
    if (!node) {
      node = { id: identity, source, label: configured?.label ?? data.container ?? data.topic ?? data.action.replaceAll('-', ' '), artifactIds: [] };
      nodes.push(node);
    }
    node.artifactIds.push(artifactId);
    nodeForArtifact.set(artifactId, identity);
  }
  if (!nodes.length) throw new Error('System presentation requires verified backend evidence.');
  const byId = new Map(observations.map(o => [o.artifactId, o.data]));
  const events: BackendTimeline['events'] = [];
  const links: BackendTimeline['links'] = [];
  const emitted = new Set<string>();
  for (const scene of composition.scenes) {
    let start = scene.startFrame;
    for (const shot of scene.shots ?? []) {
      const end = start + shot.durationInFrames;
      for (const artifactId of shot.artifactIds) {
        const data = byId.get(artifactId);
        const nodeId = nodeForArtifact.get(artifactId);
        if (!data || !nodeId || emitted.has(artifactId)) continue;
        emitted.add(artifactId);
        const add = (type: BackendTimeline['events'][number]['type'], offset: number, extra = {}) => events.push({
          id: `${artifactId}-${type}-${events.length}`, artifactId, nodeId, sceneId: scene.id, type,
          frame: Math.min(end - 1, start + Math.round(offset)), endFrame: end, observedAt: data.startedAt, ...extra,
        });
        const reveal = Math.min(composition.fps * 1.1, shot.durationInFrames * .27);
        if (data.kind === 'http') { add('request', 0); add('response', reveal); }
        else if (data.kind === 'kafka') {
          const timestamp = data.timestamp == null || !data.timestamp.trim() ? NaN : Number(data.timestamp);
          add('record', reveal, Number.isFinite(timestamp) && !Number.isNaN(new Date(timestamp).getTime()) ? { sourceTime: new Date(timestamp).toISOString() } : {});
        } else if (data.kind === 'docker_events') {
          // Preserve observed chronology. Never infer a lifecycle transition from a state snapshot.
          const lifecycle = [...(data.events ?? [])].sort((a,b) => a.timestampSeconds - b.timestampSeconds);
          if (!lifecycle.length) add('lifecycle', reveal);
          else lifecycle.forEach((event, index) => add('lifecycle', reveal + index * Math.min(composition.fps * .7, shot.durationInFrames * .5 / lifecycle.length),
            { lifecycleAction: event.action, lifecycleIndex: index, sourceTime: new Date(event.timestampSeconds * 1000).toISOString() }));
        } else add(data.kind === 'docker_inspect' ? 'state' : data.kind === 'docker_logs' ? 'log' : 'output', reveal);
      }
      start = end;
    }
    const planned = storyboard.scenes.find(s => s.id === scene.id);
    planned?.checks.forEach((check, index) => {
      if (check.type !== 'shared_identifier') return;
      const row = scene.rows[index];
      if (!row || row.artifactIds.length !== 2) throw new Error('A backend link requires a verified pair of artifacts.');
      const [leftId, rightId] = row.artifactIds;
      const left = byId.get(leftId), right = byId.get(rightId);
      if (!left || !right) return; // Browser links remain represented by their recorded evidence.
      const leftValue = left.identifiers[check.left.field], rightValue = right.identifiers[check.right.field];
      if (left.action !== check.left.action || right.action !== check.right.action ||
          left.kind !== check.left.kind || right.kind !== check.right.kind || leftValue === undefined || leftValue !== rightValue || String(leftValue) !== row.value) {
        throw new Error('A backend link must match its planned actions and captured identifiers.');
      }
      const from = nodeForArtifact.get(leftId)!, to = nodeForArtifact.get(rightId)!;
      const targetEvent = events.find(event => event.artifactId === rightId && event.type !== 'request');
      if (from !== to) links.push({ from, to, artifactIds: [leftId, rightId], sceneId: scene.id, checkIndex: index,
        frame: Math.max(scene.startFrame, targetEvent ? targetEvent.frame - Math.round(composition.fps * .75) : scene.startFrame), field: check.left.field, value: leftValue });
    });
  }
  events.sort((a,b) => a.frame - b.frame);
  return backendTimelineSchema.parse({ timing: 'editorial', options, nodes, events, observations, links });
}
