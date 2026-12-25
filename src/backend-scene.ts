import { z } from 'zod';
import type { DemoComposition } from './composition.js';
import type { BackendTimeline } from './backend-timeline.js';

const coordinate = z.number().min(-2).max(3);
const color = z.string().regex(/^#[\da-fA-F]{6}$/);
export const entityPoseSchema = z.object({
  x: coordinate, y: coordinate, width: z.number().min(.02).max(3), height: z.number().min(.02).max(3),
  opacity: z.number().min(0).max(1).default(1), rotation: z.number().min(-45).max(45).default(0),
  scale: z.number().min(.1).max(3).default(1),
});
const common = {
  id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/), ...entityPoseSchema.shape,
  revealOnClick: z.string().optional(),
  zIndex: z.number().int().min(-20).max(100).default(0),
  keyframes: z.array(entityPoseSchema.extend({ timeSeconds: z.number().min(0).max(120) })).min(1).max(32).optional(),
};
const binding = z.strictObject({ artifactId: z.uuid(), path: z.array(z.string().min(1).max(100)).min(1).max(2) });
export const backendEntitySchema = z.discriminatedUnion('type', [
  z.strictObject({type:z.literal('browser'),...common,artifactId:z.uuid(),frozenAtMs:z.number().nonnegative().optional()}),
  z.strictObject({ type: z.literal('surface'), ...common, artifactId: z.uuid(),
    view: z.enum(['exchange', 'payload', 'record', 'state', 'log', 'lifecycle']),
    omitFields: z.array(z.string().max(100)).max(32).default([]), fontSize: z.number().min(14).max(44).default(24),
  }),
  z.strictObject({ type: z.literal('field'), ...common, binding,
    label: z.string().max(80).optional(), fontSize: z.number().min(14).max(120).default(32),
    treatment: z.enum(['token', 'hero', 'plain']).default('token'),
  }),
  z.strictObject({ type: z.literal('service'), ...common, nodeId: z.string().min(1).max(200) }),
  z.strictObject({ type: z.literal('connector'), ...common, from: z.string(), to: z.string(), linkIndex: z.number().int().nonnegative() }),
  z.strictObject({ type: z.literal('text'), ...common, text: z.string().min(1).max(300),
    fontSize: z.number().min(14).max(120).default(32), color: color.optional(), weight: z.number().min(100).max(900).default(500),
  }),
  z.strictObject({ type: z.literal('shape'), ...common, color, radius: z.number().min(0).max(100).default(20) }),
]);
export const backendStageSchema = z.strictObject({
  map: z.enum(['hidden', 'compact', 'full']).default('compact'),
  transitionSeconds: z.number().min(0).max(2).default(.7),
  entities: z.array(backendEntitySchema).min(1).max(40),
});
export type BackendEntity = z.infer<typeof backendEntitySchema>;
export type EntityPose = z.infer<typeof entityPoseSchema>;
export type BackendStage = z.infer<typeof backendStageSchema>;
type Scene = DemoComposition['scenes'][number];
type Shot = NonNullable<Scene['shots']>[number];
type LocatedShot = { scene: Scene; shot: Shot; startFrame: number };

export function backendShots(composition: DemoComposition): LocatedShot[] {
  return composition.scenes.flatMap(scene => {
    let startFrame = scene.startFrame;
    return (scene.shots ?? []).map(shot => { const located = { scene, shot, startFrame }; startFrame += shot.durationInFrames; return located; });
  });
}

export function smoothProgress(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2;
}

export function mixPose(from: EntityPose, to: EntityPose, progress: number): EntityPose {
  const keys = ['x','y','width','height','scale','rotation','opacity'] as const;
  return Object.fromEntries(keys.map(key => [key, from[key] + (to[key]-from[key])*progress])) as EntityPose;
}

export function entityPose(entity: BackendEntity, seconds: number): EntityPose {
  const frames = entity.keyframes ?? [];
  if (!frames.length) return entityPoseSchema.parse(entity);
  const points = frames[0].timeSeconds === 0 ? frames : [{ ...entityPoseSchema.parse(entity), timeSeconds: 0 }, ...frames];
  if (seconds <= points[0].timeSeconds) return entityPoseSchema.parse(points[0]);
  for (let i=1;i<points.length;i++) if (seconds <= points[i].timeSeconds) {
    const before = points[i-1], after = points[i];
    return mixPose(before, after, smoothProgress((seconds-before.timeSeconds)/(after.timeSeconds-before.timeSeconds)));
  }
  return entityPoseSchema.parse(points.at(-1));
}

export function sceneEntityPose(entity: BackendEntity, seconds: number, previous: BackendEntity | undefined,
  previousDuration: number, transitionSeconds: number): EntityPose {
  const pose = entityPose(entity, seconds);
  if (!previous || transitionSeconds === 0 || seconds >= transitionSeconds) return pose;
  return mixPose(entityPose(previous, previousDuration), pose, smoothProgress(seconds/transitionSeconds));
}

export function resolveBackendField(timeline: BackendTimeline, reference: z.infer<typeof binding>): string | number | boolean | null {
  const observation = timeline.observations.find(o => o.artifactId === reference.artifactId);
  if (!observation) throw new Error('Field binding requires verified backend evidence.');
  const allowed = ['fields','body','stdout','request','identifiers','status','topic','partition','offset','container','exitCode'];
  if (!allowed.includes(reference.path[0])) throw new Error('Field binding must use captured public data.');
  let value: unknown = observation.data;
  for (const part of reference.path) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value,part)) throw new Error('Field binding does not exist in the capture.');
    value = Reflect.get(value, part);
  }
  if (value !== null && !['string','number','boolean'].includes(typeof value)) throw new Error('Field binding must resolve to a captured primitive value.');
  return value as string | number | boolean | null;
}

export function evidenceRevealFrame(timeline: BackendTimeline, artifactId: string, requestField = false): number {
  return Math.min(Infinity, ...timeline.events.filter(event => event.artifactId === artifactId && (requestField || event.type !== 'request')).map(event => event.frame));
}

function artifactFor(entity: BackendEntity): string | undefined {
  return entity.type === 'field' ? entity.binding.artifactId : entity.type === 'surface' ? entity.artifactId : undefined;
}

function identifierBinding(timeline: BackendTimeline, reference: {artifactId:string;path:string[]}, value: unknown) {
  const observation=timeline.observations.find(o=>o.artifactId===reference.artifactId);
  return reference.path.length===2 && ['identifiers','body','fields','stdout'].includes(reference.path[0]) &&
    observation?.data.identifiers[reference.path[1]]===value;
}

function correlated(timeline: BackendTimeline, before: string, after: string, value?: string | number | boolean | null) {
  const seen=new Set([before]), pending=[before];
  while(pending.length) {
    const current=pending.shift()!;
    for(const link of timeline.links) {
      if(value!==undefined && link.value!==value) continue;
      if(!link.artifactIds.includes(current)) continue;
      for(const id of link.artifactIds) {
        if(id===after) return true;
        if(!seen.has(id)) {seen.add(id);pending.push(id);}
      }
    }
  }
  return false;
}

export function validateBackendStages(composition: DemoComposition) {
  const timeline = composition.backend;
  const shots = backendShots(composition);
  const remembered = new Map<string,BackendEntity>();
  for (let index=0;index<shots.length;index++) {
    const { shot, startFrame } = shots[index];
    if (!shot.stage) continue;
    if (!timeline) throw new Error('A backend stage requires a generated backend timeline.');
    const ids = new Set(shot.stage.entities.map(e=>e.id));
    if (ids.size !== shot.stage.entities.length) throw new Error('Backend entity IDs must be unique within each shot.');
    if (shot.stage.transitionSeconds > shot.durationSeconds) throw new Error('A stage transition must fit its shot.');
    for (const entity of shot.stage.entities) {
      const frames = entity.keyframes ?? [];
      if (frames.some((f,i)=>f.timeSeconds > shot.durationSeconds || i>0 && f.timeSeconds <= frames[i-1].timeSeconds)) throw new Error('Entity keyframes must increase within the shot.');
      if(entity.type==='browser') {
        const panel=composition.scenes.flatMap(s=>s.panels??[]).find(p=>p.id===entity.artifactId&&p.source==='browser');
        if(!panel?.recordingMs) throw new Error('Browser entities require verified recorded media.');
        if(entity.frozenAtMs!==undefined) {
          const shown=shots.filter(s=>s.startFrame<startFrame&&s.shot.artifactIds.includes(entity.artifactId)).reduce((end,s)=>Math.max(end,((s.shot.mediaStartSeconds??0)+s.shot.durationSeconds)*1000),0);
          if(entity.frozenAtMs>=panel.recordingMs || entity.frozenAtMs>shown+1) throw new Error('Context browser frames must have already been shown.');
        } else if(!shot.artifactIds.includes(entity.artifactId)) throw new Error('Playing browser media must be selected in the shot.');
      }
      const artifactId = artifactFor(entity);
      if (artifactId) {
        const observation = timeline.observations.find(o=>o.artifactId === artifactId);
        if (!observation) throw new Error('Backend entities must reference verified evidence.');
        if (!shot.artifactIds.includes(artifactId) && evidenceRevealFrame(timeline,artifactId) > startFrame) throw new Error('Context evidence must have been revealed before this shot.');
        if (entity.type === 'surface') {
          const kind = observation.data.kind;
          const valid = entity.view === 'payload' || entity.view === 'exchange' && kind === 'http' || entity.view === 'record' && kind === 'kafka' ||
            entity.view === 'state' && kind === 'docker_inspect' || entity.view === 'log' && kind === 'docker_logs' || entity.view === 'lifecycle' && kind === 'docker_events';
          if (!valid) throw new Error('An evidence surface must match the captured source type.');
        }
      }
      if (entity.type === 'field') resolveBackendField(timeline,entity.binding);
      if (entity.type === 'service' && !timeline.nodes.some(n=>n.id===entity.nodeId)) throw new Error('Service entities must reference a verified backend node.');
      if (entity.type === 'connector') {
        const link = timeline.links[entity.linkIndex];
        const from = shot.stage.entities.find(e=>e.id===entity.from), to = shot.stage.entities.find(e=>e.id===entity.to);
        const matches = (e: BackendEntity | undefined, nodeId: string, id: string) => e && (e.type==='service' ? e.nodeId===nodeId : artifactFor(e)===id);
        if (!link || !matches(from,link.from,link.artifactIds[0]) || !matches(to,link.to,link.artifactIds[1])) throw new Error('Connectors require a verified correlation and matching endpoints.');
      }
      const previous = remembered.get(entity.id);
      if (previous) {
        if (previous.type !== entity.type) throw new Error('Persistent entities must keep their type.');
        if (entity.type==='field' && previous.type==='field' && resolveBackendField(timeline,entity.binding)!==resolveBackendField(timeline,previous.binding)) throw new Error('Persistent fields must keep their verified value.');
        if (entity.type==='service' && previous.type==='service' && entity.nodeId!==previous.nodeId) throw new Error('Persistent service entities must keep their node.');
        const before = artifactFor(previous), after = artifactFor(entity);
        if (before && after && before !== after) {
          if (entity.type==='field' && previous.type==='field' && (!identifierBinding(timeline,previous.binding,resolveBackendField(timeline,previous.binding)) || !identifierBinding(timeline,entity.binding,resolveBackendField(timeline,entity.binding)))) throw new Error('Persistent source changes must bind captured identifiers.');
          const shared = correlated(timeline,before,after,entity.type==='field' ? resolveBackendField(timeline,entity.binding) : undefined);
          if (!shared) throw new Error('Persistent evidence can change sources only through a verified correlation.');
        }
      }
      remembered.set(entity.id,entity);
    }
  }
}
