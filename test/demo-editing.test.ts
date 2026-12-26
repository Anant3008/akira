import {expect,test} from 'vitest';
import {composeDemo,editPlanSchema} from '../src/composition.js';
import {directionSchema} from '../src/direction.js';
import {storyboardSchema,verifyStoryboard} from '../src/storyboard.js';
import {demoChangesSchema,editDemo} from '../src/demo-editing.js';
const sid='fa83ea6c-1b03-4bee-9f14-c1b07121be00',vid='fa83ea6c-1b03-4bee-9f14-c1b07121be01',aid='fa83ea6c-1b03-4bee-9f14-c1b07121be02';
const plan=storyboardSchema.parse({title:'An order',scenes:[{id:'api',title:'Accepted',durationSeconds:6,checks:[{type:'value',kind:'http',action:'submit',equals:202}]}]});
const captures=[{id:aid,data:{kind:'http',action:'submit',status:202,body:{orderId:'demo'},identifiers:{orderId:'demo'}}}];
const report=verifyStoryboard(plan,captures);
const make=()=>composeDemo(sid,vid,plan,report,undefined,captures,editPlanSchema.parse([{sceneId:'api',shots:[{durationSeconds:6,checkIndexes:[0],stage:{entities:[{id:'response',type:'surface',artifactId:aid,view:'exchange',x:.05,y:.3,width:.9,height:.5}]}}]}]),undefined,directionSchema.parse({style:'system',theme:{accent:'#123456'}}));
const edit=(changes:unknown)=>editDemo(make(),demoChangesSchema.parse(changes),plan,report,undefined,captures);
test('compound edits preserve evidence and parent while changing timing, framing and theme',()=>{
 const parent=make(),before=JSON.stringify(parent);
 const revised=editDemo(parent,demoChangesSchema.parse([
  {type:'duration',sceneId:'api',shotIndex:0,durationSeconds:4},
  {type:'text',sceneId:'api',shotIndex:0,title:'Inspect the response'},
  {type:'focus',sceneId:'api',shotIndex:0,entityId:'response',zoom:1.2},
  {type:'theme',theme:{surface:'#fffaf0'}},
 ]),plan,report,undefined,captures);
 expect(JSON.stringify(parent)).toBe(before);
 expect(revised.durationInFrames).toBe(96);
 expect(revised.scenes[0].rows).toEqual(parent.scenes[0].rows);
 expect(revised.scenes[0].shots![0]).toMatchObject({artifactIds:[aid],caption:parent.scenes[0].shots![0].caption,title:'Inspect the response',camera:[{timeSeconds:0,x:.5,y:.55,zoom:1.2}]});
 expect(revised.direction!.theme).toMatchObject({surface:'#fffaf0',accent:'#123456'});
 expect(revised.backend!.options.palette.surface).toBe('#fffaf0');
});
test('invalid compound edits reject without changing the parent',()=>{
 const parent=make(),before=JSON.stringify(parent);
 expect(()=>editDemo(parent,demoChangesSchema.parse([{type:'text',sceneId:'api',shotIndex:0,title:'A title'},{type:'geometry',sceneId:'api',shotIndex:0,entityId:'missing',x:0}]),plan,report,undefined,captures)).toThrow('Unknown stage entity');
 expect(JSON.stringify(parent)).toBe(before);
 expect(()=>edit([{type:'duration',sceneId:'api',shotIndex:0,durationSeconds:7}])).toThrow('budget');
 expect(()=>edit([{type:'focus',sceneId:'missing',shotIndex:0,x:.5,y:.5,zoom:1.2}])).toThrow('Unknown shot');
 expect(()=>edit([{type:'music_volume',volume:.1}])).toThrow('no soundtrack');
});
test('geometry can resize an existing context entity while preserving its evidence',()=>{
 const revised=edit([{type:'geometry',sceneId:'api',shotIndex:0,entityId:'response',x:.1,width:.8}]);
 expect(revised.scenes[0].shots![0].stage!.entities[0]).toMatchObject({id:'response',artifactId:aid,x:.1,width:.8});
});
test('shortening a browser scene cannot hide the verified result',()=>{
 const browserPlan=storyboardSchema.parse({title:'App',scenes:[{id:'app',title:'App',durationSeconds:6,checks:[{type:'value',kind:'browser',action:'view',field:'status',equals:'processed'}]}]});
 const sources=[{id:aid,data:{kind:'browser',action:'view',fields:{status:'processed'},identifiers:{},recordingMs:5500,resultObservedMs:5000}}];
 const verified=verifyStoryboard(browserPlan,sources),base=composeDemo(sid,vid,browserPlan,verified,undefined,sources);
 expect(()=>editDemo(base,demoChangesSchema.parse([{type:'duration',sceneId:'app',shotIndex:0,durationSeconds:4}]),browserPlan,verified,undefined,sources)).toThrow('hide the verified browser result');
});
test('unsupported edits and attempts to replace evidence bindings are rejected',()=>{
 expect(()=>demoChangesSchema.parse([{type:'geometry',sceneId:'api',shotIndex:0,entityId:'response',artifactId:vid}])).toThrow();
 expect(()=>demoChangesSchema.parse([{type:'delete_evidence',sceneId:'api',shotIndex:0}])).toThrow();
 expect(()=>edit([{type:'theme',theme:{}}])).toThrow('at least one');
});

test('duration edits cannot silently misalign timed effects',()=>{
 const base=make();base.direction!.effects=[{artifactId:aid,atSeconds:5,startSeconds:0,durationSeconds:.1,volume:.2}];
 expect(()=>editDemo(base,demoChangesSchema.parse([{type:'duration',sceneId:'api',shotIndex:0,durationSeconds:4}]),plan,report,undefined,captures)).toThrow('effect retiming');
});

test('an edit preserves backend node ordering even when captures are loaded in a different order',()=>{
 const expanded=storyboardSchema.parse({...plan,scenes:[{...plan.scenes[0],checks:[...plan.scenes[0].checks,{type:'value',kind:'http',action:'lookup',equals:200}]}]});
 const sources=[...captures,{id:vid,data:{kind:'http',action:'lookup',status:200,body:{},identifiers:{}}}];
 const verified=verifyStoryboard(expanded,sources);
 const parent=composeDemo(sid,vid,expanded,verified,undefined,sources,undefined,undefined,directionSchema.parse({style:'system'}));
 const edited=editDemo(parent,demoChangesSchema.parse([{type:'theme',theme:{surface:'#ffffff'}}]),expanded,verified,undefined,[...sources].reverse());
 expect(edited.backend!.nodes.map(node=>node.id)).toEqual(parent.backend!.nodes.map(node=>node.id));
});
