import { expect, test } from 'vitest';
import { backendStageSchema, entityPose, sceneEntityPose, resolveBackendField, evidenceRevealFrame, validateBackendStages } from '../src/backend-scene.js';
import { composeDemo, editPlanSchema } from '../src/composition.js';
import { directionSchema } from '../src/direction.js';
import { storyboardSchema, verifyStoryboard } from '../src/storyboard.js';

const uuid=(n:number)=>`fa83ea6c-1b03-4bee-9f14-c1b07121bb${String(n).padStart(2,'0')}`;
const captures=[
  {id:uuid(2),data:{kind:'http',action:'submit',request:{method:'POST',path:'/orders/demo-order'},status:202,body:{orderId:'demo-order'},identifiers:{orderId:'demo-order'}}},
  {id:uuid(3),data:{kind:'kafka',action:'observe',topic:'orders',partition:0,offset:'17',fields:{orderId:'demo-order',event:'OrderCreated'},identifiers:{orderId:'demo-order'}}},
];
const plan=storyboardSchema.parse({title:'Identity continuity',scenes:[
  {id:'api',title:'API',durationSeconds:4,checks:[{type:'value',kind:'http',action:'submit',equals:202}]},
  {id:'record',title:'Record',durationSeconds:4,checks:[{type:'value',kind:'kafka',action:'observe',field:'event',equals:'OrderCreated'},
    {type:'shared_identifier',left:{kind:'http',action:'submit',field:'orderId'},right:{kind:'kafka',action:'observe',field:'orderId'}}]},
]});
const direction=directionSchema.parse({style:'system'});
const field=(id:string,artifactId:string,path:string[],x=.1)=>({id,type:'field',binding:{artifactId,path},x,y:.3,width:.5,height:.2});
const base=()=>composeDemo(uuid(0),uuid(1),plan,verifyStoryboard(plan,captures),undefined,captures,undefined,undefined,direction);

test('an identity transition starts at its previous final geometry and reaches the new geometry',()=>{
  const previous=backendStageSchema.parse({entities:[field('order',uuid(2),['body','orderId'],.1)]}).entities[0];
  const current=backendStageSchema.parse({entities:[field('order',uuid(3),['fields','orderId'],.7)]}).entities[0];
  expect(sceneEntityPose(current,0,previous,4,1)).toEqual(entityPose(previous,4));
  expect(sceneEntityPose(current,1,previous,4,1)).toEqual(entityPose(current,1));
  expect(sceneEntityPose(current,.5,previous,4,1).x).toBeCloseTo(.4);
});

test('field bindings resolve captured values and reject absent, inherited, or nonprimitive properties',()=>{
  const timeline=base().backend!;
  expect(resolveBackendField(timeline,{artifactId:uuid(2),path:['body','orderId']})).toBe('demo-order');
  expect(()=>resolveBackendField(timeline,{artifactId:uuid(2),path:['body','privateNote']})).toThrow('does not exist');
  expect(()=>resolveBackendField(timeline,{artifactId:uuid(2),path:['body','constructor']})).toThrow('does not exist');
  expect(()=>resolveBackendField(timeline,{artifactId:uuid(2),path:['body']})).toThrow('primitive');
});

test('stage edits retain verified identity across sources and select system rendering',()=>{
  const edits=editPlanSchema.parse([
    {sceneId:'api',shots:[{durationSeconds:4,checkIndexes:[0],stage:{entities:[field('order',uuid(2),['body','orderId'])]}}]},
    {sceneId:'record',shots:[{durationSeconds:4,checkIndexes:[0,1],stage:{entities:[field('order',uuid(3),['fields','orderId'],.55)]}}]},
  ]);
  const composition=composeDemo(uuid(0),uuid(1),plan,verifyStoryboard(plan,captures),undefined,captures,edits,undefined,direction);
  expect(composition.scenes.every(scene=>scene.shots![0].layout==='system')).toBe(true);
  expect(()=>validateBackendStages(composition)).not.toThrow();
  const response=composition.backend!.events.find(e=>e.type==='response')!;
  expect(evidenceRevealFrame(composition.backend!,uuid(2))).toBe(response.frame);
  expect(evidenceRevealFrame(composition.backend!,uuid(2),true)).toBe(0);
});

test('persistent evidence cannot change value or sources without a verified link',()=>{
  const composition=base();
  composition.scenes[0].shots![0].stage=backendStageSchema.parse({entities:[field('order',uuid(2),['body','orderId'])]});
  composition.scenes[1].shots![0].stage=backendStageSchema.parse({entities:[field('order',uuid(3),['fields','orderId'])]});
  composition.backend!.links=[];
  expect(()=>validateBackendStages(composition)).toThrow('verified correlation');
  composition.scenes[1].shots![0].stage=backendStageSchema.parse({entities:[field('order',uuid(2),['status'])]});
  expect(()=>validateBackendStages(composition)).toThrow('verified value');
});

test('connectors must bind the actual endpoints of their verified correlation',()=>{
  const composition=base();
  const timeline=composition.backend!;
  const [from,to]=timeline.nodes;
  const service=(id:string,nodeId:string)=>({id,type:'service',nodeId,x:.1,y:.2,width:.2,height:.2});
  const connector={id:'handoff',type:'connector',from:'from',to:'to',linkIndex:0,x:0,y:0,width:.1,height:.1};
  composition.scenes[1].shots![0].stage=backendStageSchema.parse({entities:[service('from',from.id),service('to',to.id),connector]});
  expect(()=>validateBackendStages(composition)).not.toThrow();
  composition.scenes[1].shots![0].stage=backendStageSchema.parse({entities:[service('from',to.id),service('to',from.id),connector]});
  expect(()=>validateBackendStages(composition)).toThrow('matching endpoints');
});

test('stage keys and timing are checked before rendering and context cannot reveal a future observation',()=>{
  const composition=base();
  const entity=field('order',uuid(2),['body','orderId']);
  composition.scenes[0].shots![0].stage=backendStageSchema.parse({entities:[entity,entity]});
  expect(()=>validateBackendStages(composition)).toThrow('unique');
  composition.scenes[0].shots![0].stage=backendStageSchema.parse({entities:[field('future',uuid(3),['fields','orderId'])]});
  expect(()=>validateBackendStages(composition)).toThrow('revealed before');
  composition.scenes[0].shots![0].stage=backendStageSchema.parse({entities:[{...entity,keyframes:[{timeSeconds:3,x:.3,y:.3,width:.5,height:.2},{timeSeconds:2,x:.4,y:.3,width:.5,height:.2}]}]});
  expect(()=>validateBackendStages(composition)).toThrow('increase');
});
