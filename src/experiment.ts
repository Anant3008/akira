import {z} from 'zod';
import {actionNameSchema,captureKindSchema} from './capture.js';
const text=z.string().trim().min(1).max(500);
const checkRef=z.strictObject({sceneId:actionNameSchema,checkIndex:z.number().int().min(0).max(7)});
export const narrativeBeatSchema=z.strictObject({
 phase:z.enum(['baseline','intervention','observation','outcome']),purpose:text,transition:text,
 evidenceCheckIndexes:z.array(z.number().int().min(0).max(7)).min(1).max(8)
  .refine(indices=>new Set(indices).size===indices.length,'Beat check indexes must be unique.'),
});
export const experimentSchema=z.strictObject({
 question:z.string().trim().min(1).max(120),
 workload:z.strictObject({description:text,bounds:text}),
 initialConditions:z.array(text).min(1).max(12),
 intervention:z.strictObject({description:text,action:z.strictObject({kind:captureKindSchema,action:actionNameSchema}).optional()}),
 anchor:z.strictObject({kind:z.enum(['request','message','queue','workload','service']),label:text}),
 measurements:z.array(z.strictObject({id:actionNameSchema,label:text,unit:text,collectionWindow:text,evidence:checkRef})).max(24).default([]),
 successCriteria:z.array(z.strictObject({id:actionNameSchema,description:text,evidence:z.array(checkRef).min(1).max(12)})).min(1).max(12)
  .refine(items=>new Set(items.map(item=>item.id)).size===items.length,'Criterion IDs must be unique.'),
 limitations:z.array(text).min(1).max(12),
}).refine(experiment=>new Set(experiment.measurements.map(m=>m.id)).size===experiment.measurements.length,'Measurement IDs must be unique.');

type Scene={id:string;checks:unknown[];beat?:z.infer<typeof narrativeBeatSchema>};
export function validateExperiment(plan:{experiment?:z.infer<typeof experimentSchema>;scenes:Scene[]},ctx:z.RefinementCtx) {
 if(!plan.experiment) {
  if(plan.scenes.some(scene=>scene.beat))ctx.addIssue({code:'custom',message:'Narrative beats require an experiment specification.'});
  return;
 }
 let previous=-1;
 const phases=['baseline','intervention','observation','outcome'];
 for(const scene of plan.scenes) {
  if(!scene.beat){ctx.addIssue({code:'custom',message:'Every experiment scene needs an evidence-linked narrative beat.'});continue;}
  const index=phases.indexOf(scene.beat.phase);
  if(index<previous)ctx.addIssue({code:'custom',message:'Experiment beats must follow baseline, intervention, observation, outcome order.'});
  previous=index;
  if(scene.beat.evidenceCheckIndexes.some(i=>i>=scene.checks.length))ctx.addIssue({code:'custom',message:'A beat references a missing scene check.'});
 }
 for(const phase of phases)if(!plan.scenes.some(s=>s.beat?.phase===phase))ctx.addIssue({code:'custom',message:`Experiment needs a ${phase} beat.`});
 const valid=(ref:z.infer<typeof checkRef>)=>{
  const scene=plan.scenes.find(s=>s.id===ref.sceneId);
  return Boolean(scene?.checks[ref.checkIndex]&&scene.beat?.evidenceCheckIndexes.includes(ref.checkIndex));
 };
 const intervention=plan.experiment.intervention.action;
 if(intervention&&!plan.scenes.some(scene=>scene.beat?.phase==='intervention'&&scene.checks.some(raw=>{
  const check=raw as {type:string;kind?:string;action?:string;left?:{kind:string;action:string};right?:{kind:string;action:string}};
  const refs=check.type==='shared_identifier'?[check.left,check.right]:[check];
  return refs.some(ref=>ref?.kind===intervention.kind&&ref?.action===intervention.action);
 })))ctx.addIssue({code:'custom',message:'The declared intervention action needs an intervention beat check.'});
 for(const criterion of plan.experiment.successCriteria) {
  if(criterion.evidence.some(ref=>!valid(ref)))ctx.addIssue({code:'custom',message:'Success criteria must reference checks selected by narrative beats.'});
  if(!criterion.evidence.some(ref=>plan.scenes.find(s=>s.id===ref.sceneId)?.beat?.phase==='outcome'))ctx.addIssue({code:'custom',message:'Every success criterion needs outcome evidence.'});
 }
 for(const measurement of plan.experiment.measurements) {
  if(!valid(measurement.evidence)){ctx.addIssue({code:'custom',message:'Measurement must reference a selected narrative check.'});continue;}
  const check=plan.scenes.find(s=>s.id===measurement.evidence.sceneId)!.checks[measurement.evidence.checkIndex] as {type?:string;equals?:unknown};
  if(check.type!=='value'||typeof check.equals!=='number')ctx.addIssue({code:'custom',message:'Measurements must reference numeric value checks.'});
 }
}

export const experimentAssessmentSchema=z.object({
 question:z.string(),limitations:z.array(z.string()),
 criteria:z.array(z.object({id:z.string(),description:z.string(),status:z.enum(['supported','not_supported','missing_evidence']),
  evidence:z.array(z.object({sceneId:z.string(),checkIndex:z.number(),artifactIds:z.array(z.string()),passed:z.boolean(),observed:z.json()}))})),
 measurements:z.array(z.object({id:z.string(),label:z.string(),unit:z.string(),collectionWindow:z.string(),sceneId:z.string(),checkIndex:z.number(),
  value:z.number().nullable(),artifactIds:z.array(z.string()),matchesExpected:z.boolean()})),
});
export function assessExperiment(experiment:z.infer<typeof experimentSchema>,scenes:{id:string;checks:{passed:boolean;observed:unknown;artifactIds:string[]}[]}[]) {
 const row=(ref:z.infer<typeof checkRef>)=>scenes.find(s=>s.id===ref.sceneId)!.checks[ref.checkIndex];
 const criteria=experiment.successCriteria.map(criterion=>{
  const evidence=criterion.evidence.map(ref=>({...ref,...row(ref)}));
  const missing=evidence.some(e=>!e.artifactIds.length||e.observed===null||(Array.isArray(e.observed)&&e.observed.some(v=>v===null)));
  return {id:criterion.id,description:criterion.description,status:missing?'missing_evidence' as const:evidence.every(e=>e.passed)?'supported' as const:'not_supported' as const,
   evidence:evidence.map(({sceneId,checkIndex,artifactIds,passed,observed})=>({sceneId,checkIndex,artifactIds,passed,observed}))};
 });
 const measurements=experiment.measurements.map(m=>{const result=row(m.evidence);return {id:m.id,label:m.label,unit:m.unit,collectionWindow:m.collectionWindow,...m.evidence,
  value:typeof result.observed==='number'?result.observed:null,artifactIds:result.artifactIds,matchesExpected:result.passed};});
 return experimentAssessmentSchema.parse({question:experiment.question,limitations:experiment.limitations,criteria,measurements});
}
