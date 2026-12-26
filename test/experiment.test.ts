import {readFileSync} from 'node:fs';
import {expect,test} from 'vitest';
import {storyboardSchema,verifyStoryboard} from '../src/storyboard.js';
import {composeDemo} from '../src/composition.js';
const uuid=(n:number)=>`fa83ea6c-1b03-4bee-9f14-c1b07121bf${String(n).padStart(2,'0')}`;
const input=()=>JSON.parse(readFileSync(new URL('../examples/distributed-orders/experiment-storyboard.json',import.meta.url),'utf8'));
const sources=()=>[
 {id:uuid(1),data:{kind:'docker_inspect',action:'inspect-worker',container:'worker',fields:{running:true,restartCount:0},identifiers:{}}},
 {id:uuid(2),data:{kind:'http',action:'submit-order',status:202,body:{orderId:'demo-run-001'},identifiers:{orderId:'demo-run-001'}}},
 {id:uuid(3),data:{kind:'kafka',action:'observe-order-event',topic:'orders',fields:{event:'OrderCreated',orderId:'demo-run-001'},identifiers:{orderId:'demo-run-001'}}},
 {id:uuid(4),data:{kind:'docker_logs',action:'observe-worker-log',container:'worker',fields:{status:'processed',orderId:'demo-run-001'},identifiers:{orderId:'demo-run-001'}}},
];
test('an experiment produces evidence-linked criteria, units and narrative composition',()=>{
 const plan=storyboardSchema.parse(input()),captures=sources(),report=verifyStoryboard(plan,captures);
 expect(report.outcome).toBe('complete');
 expect(report.experiment!.criteria[0]).toMatchObject({status:'supported',evidence:[{artifactIds:[uuid(2)]},{},{},{}]});
 expect(report.experiment!.measurements[0]).toMatchObject({value:0,unit:'restarts',artifactIds:[uuid(1)],matchesExpected:true});
 const c=composeDemo(uuid(0),uuid(9),plan,report,undefined,captures,undefined,{openingSeconds:2,closingSeconds:2,closingSceneId:'result',closingCheckIndex:0});
 expect(c.experiment!.assessment.criteria[0].status).toBe('supported');
 expect(c.scenes.map(scene=>scene.beat!.phase)).toEqual(['baseline','intervention','observation','outcome']);
 expect(c.scenes[0].shots![0].subtitle).toBe(plan.scenes[0].beat!.purpose);
 expect(c.closing!.caption).toContain('1 of 1 supported');
});
test('failed observations and missing evidence remain distinguishable in partial reports',()=>{
 const plan=storyboardSchema.parse(input());
 const changed=sources();changed[3].data.fields!.status='failed';
 const failed=verifyStoryboard(plan,changed);
 expect(failed.outcome).toBe('partial');expect(failed.experiment!.criteria[0].status).toBe('not_supported');
 expect(failed.experiment!.criteria[0].evidence[2].observed).toBe('failed');
 const missing=verifyStoryboard(plan,sources().slice(0,3));
 expect(missing.experiment!.criteria[0].status).toBe('missing_evidence');
 const c=composeDemo(uuid(0),uuid(9),plan,missing,undefined,sources().slice(0,3));
 expect(c.outcome).toBe('partial');expect(c.experiment!.assessment.criteria[0].status).toBe('missing_evidence');
 expect(c.scenes.some(scene=>scene.id==='result')).toBe(false);
});
test('a measurement records the actual numeric observation even when its check fails',()=>{
 const captures=sources();captures[0].data.fields!.restartCount=2;
 const report=verifyStoryboard(storyboardSchema.parse(input()),captures);
 expect(report.outcome).toBe('partial');
 expect(report.experiment!.measurements[0]).toMatchObject({value:2,matchesExpected:false});
});
test('rejects missing, reordered and ungrounded experiment beats',()=>{
 const missing=input();delete missing.scenes[0].beat;expect(()=>storyboardSchema.parse(missing)).toThrow('Every experiment scene');
 const reordered=input();[reordered.scenes[0],reordered.scenes[1]]=[reordered.scenes[1],reordered.scenes[0]];expect(()=>storyboardSchema.parse(reordered)).toThrow('order');
 const invalid=input();invalid.scenes[0].beat.evidenceCheckIndexes=[7];expect(()=>storyboardSchema.parse(invalid)).toThrow('missing scene check');
 const metric=input();metric.experiment.measurements[0].evidence.checkIndex=0;expect(()=>storyboardSchema.parse(metric)).toThrow('numeric value');
 const criterion=input();criterion.experiment.successCriteria[0].evidence=[{sceneId:'baseline',checkIndex:0}];expect(()=>storyboardSchema.parse(criterion)).toThrow('outcome evidence');
 const intervention=input();intervention.experiment.intervention.action.action='another-action';expect(()=>storyboardSchema.parse(intervention)).toThrow('intervention beat check');
});
test('legacy storyboards still verify and experiment conclusions are recomputed from checks',()=>{
 const legacy=input();delete legacy.experiment;for(const scene of legacy.scenes)delete scene.beat;
 expect(verifyStoryboard(storyboardSchema.parse(legacy),sources()).experiment).toBeUndefined();
 const plan=storyboardSchema.parse(input()),report=verifyStoryboard(plan,sources().slice(0,3));
 report.experiment!.criteria[0].status='supported';
 const c=composeDemo(uuid(0),uuid(9),plan,report,undefined,sources().slice(0,3));
 expect(c.experiment!.assessment.criteria[0].status).toBe('missing_evidence');
});
