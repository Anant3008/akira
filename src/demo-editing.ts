import { z } from 'zod';
import { compositionSchema, composeDemo, editPlanSchema, storySchema, type DemoComposition } from './composition.js';
import { directionSchema } from './direction.js';
import type { Exploration } from './exploration.js';

const shotTarget={sceneId:z.string().min(1),shotIndex:z.number().int().min(0).max(7)};
const color=z.string().regex(/^#(?:[\da-fA-F]{3}|[\da-fA-F]{4}|[\da-fA-F]{6}|[\da-fA-F]{8})$/);
const themePatch=z.strictObject({background:color.optional(),surface:color.optional(),foreground:color.optional(),accent:color.optional(),muted:color.optional(),
  fontFamily:z.string().min(1).max(150).optional(),displayFamily:z.string().min(1).max(150).optional()});
export const demoChangesSchema=z.array(z.discriminatedUnion('type',[
 z.strictObject({type:z.literal('duration'),...shotTarget,durationSeconds:z.number().int().min(1).max(120)}),
 z.strictObject({type:z.literal('text'),...shotTarget,title:z.string().min(1).max(100).optional(),subtitle:z.string().max(180).optional()}),
 z.strictObject({type:z.literal('theme'),theme:themePatch}),
 z.strictObject({type:z.literal('focus'),...shotTarget,entityId:z.string().optional(),x:z.number().min(0).max(1).optional(),y:z.number().min(0).max(1).optional(),zoom:z.number().min(1).max(2.2)}).refine(c=>Boolean(c.entityId)||(c.x!==undefined&&c.y!==undefined),'Focus requires an entity or coordinates.'),
 z.strictObject({type:z.literal('geometry'),...shotTarget,entityId:z.string(),x:z.number().min(-2).max(3).optional(),y:z.number().min(-2).max(3).optional(),
   width:z.number().min(.02).max(3).optional(),height:z.number().min(.02).max(3).optional(),scale:z.number().min(.1).max(3).optional(),rotation:z.number().min(-45).max(45).optional()}),
 z.strictObject({type:z.literal('music_volume'),volume:z.number().min(0).max(1)}),
])).min(1).max(32);
export type DemoChanges=z.infer<typeof demoChangesSchema>;

export function editDemo(base:DemoComposition,changes:DemoChanges,plan:unknown,report:unknown,architecture:Exploration|undefined,captures:{id:string;data:Record<string,unknown>}[]) {
 const original=compositionSchema.parse(base);
 const edits=editPlanSchema.parse(original.scenes.map(scene=>({sceneId:scene.id,shots:(scene.shots??[]).map(({durationInFrames,caption,artifactIds,...shot})=>shot)})));
 const direction=structuredClone(original.direction??directionSchema.parse({style:'evidence'}));
 const parsed=demoChangesSchema.parse(changes);
 const durationTargets=new Set<string>();
 for(const change of parsed) {
  if(change.type==='theme') {
   if(!Object.keys(change.theme).length)throw new Error('A theme change needs at least one property.');
   Object.assign(direction.theme,change.theme);
   if(original.backend)direction.system=directionSchema.parse({...direction,system:{...direction.system,appearance:'inherit'}}).system;
   continue;
  }
  if(change.type==='music_volume') {
   if(!direction.audio)throw new Error('This composition has no soundtrack. Import and attach one before editing its volume.');
   direction.audio.volume=change.volume;continue;
  }
  const scene=edits.find(s=>s.sceneId===change.sceneId),shot=scene?.shots[change.shotIndex];
  if(!shot)throw new Error(`Unknown shot ${change.sceneId}[${change.shotIndex}].`);
  if(change.type==='duration') {
   if(change.durationSeconds!==shot.durationSeconds&&direction.effects?.length)throw new Error('Duration edits with timed sound effects require explicit effect retiming through compose_demo.');
   shot.durationSeconds=change.durationSeconds;durationTargets.add(`${change.sceneId}:${change.shotIndex}`);direction.allowShorterScenes=true;
  }
  if(change.type==='text') {
   if(change.title===undefined&&change.subtitle===undefined)throw new Error('A text change needs a title or subtitle.');
   if(change.title!==undefined)shot.title=change.title;
   if(change.subtitle!==undefined)shot.subtitle=change.subtitle;
  }
  if(change.type==='focus') {
   const source=original.scenes.find(s=>s.id===change.sceneId)!;
   const browserOnly=source.panels?.filter(p=>source.shots![change.shotIndex].artifactIds.includes(p.id)).every(p=>p.source==='browser');
   if(!shot.stage&&shot.layout!=='product'&&!browserOnly)throw new Error('Camera editing requires a staged backend or product shot.');
   const entity=shot.stage?.entities.find(e=>e.id===change.entityId);
   if(entity?.keyframes?.length)throw new Error('Animated focus targets require camera keyframes through compose_demo.');
   if(change.entityId&&!entity)throw new Error(`Unknown focus entity ${change.entityId}.`);
   shot.camera=[{timeSeconds:0,x:entity?entity.x+entity.width/2:change.x!,y:entity?entity.y+entity.height/2:change.y!,zoom:change.zoom}];
  }
  if(change.type==='geometry') {
   const entity=shot.stage?.entities.find(e=>e.id===change.entityId);
   if(!entity)throw new Error(`Unknown stage entity ${change.entityId}.`);
   if(entity.keyframes?.length)throw new Error('This entity has animated geometry. Edit its keyframes with compose_demo rather than changing only its base pose.');
   const {type,sceneId,shotIndex,entityId,...patch}=change;
   if(!Object.keys(patch).length)throw new Error('A geometry change needs at least one property.');
   Object.assign(entity,patch);
  }
 }
 // A duration edit must not silently cut off the recorded outcome. All animation,
 // phase, identity and budget constraints are rechecked by the normal composer.
 for(const scene of edits) for(const [index,shot] of scene.shots.entries()) {
  if(!durationTargets.has(`${scene.sceneId}:${index}`)||shot.browserPhase==='action')continue;
  const source=original.scenes.find(s=>s.id===scene.sceneId)!;
  const selected=source.shots![index].artifactIds;
  for(const panel of source.panels??[]) {
   if(panel.source!=='browser'||!selected.includes(panel.id))continue;
   const playing=!shot.stage||shot.stage.entities.some(e=>e.type==='browser'&&e.artifactId===panel.id&&e.frozenAtMs===undefined)||shot.layers?.some(l=>l.type==='media'&&l.artifactId===panel.id);
   if(playing && (shot.mediaStartSeconds+shot.durationSeconds)*1000<(panel.resultObservedMs??panel.recordingMs??0))throw new Error('Duration edit would hide the verified browser result.');
  }
 }
 const story=original.opening&&original.closing?storySchema.parse({openingSeconds:original.opening.durationInFrames/original.fps,
  closingSeconds:original.closing.durationInFrames/original.fps,closingSceneId:original.closing.sceneId,closingCheckIndex:original.closing.checkIndex}):undefined;
 const observationOrder=new Map(original.backend?.observations.map((observation,index)=>[observation.artifactId,index])??[]);
 const orderedCaptures=[...captures].sort((a,b)=>(observationOrder.get(a.id)??Infinity)-(observationOrder.get(b.id)??Infinity));
 return composeDemo(original.storyboardId,original.verificationId,plan,report,architecture,orderedCaptures,edits,story,direction);
}
