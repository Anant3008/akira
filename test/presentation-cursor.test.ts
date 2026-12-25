import { expect, test } from 'vitest';
import { composeDemo, editPlanSchema } from '../src/composition.js';
import { directionSchema } from '../src/direction.js';
import { storyboardSchema, verifyStoryboard } from '../src/storyboard.js';
import { clickRevealFrame, presentationCursorAt, stagePoint, validateCursorTracks } from '../src/presentation-cursor.js';
import { browserShotDelay } from '../src/video-timing.js';

const sid='fa83ea6c-1b03-4bee-9f14-c1b07121bc00',vid='fa83ea6c-1b03-4bee-9f14-c1b07121bc01',bid='fa83ea6c-1b03-4bee-9f14-c1b07121bc02';
const captures=[{id:bid,data:{kind:'browser',action:'create',identifiers:{},fields:{status:'processed'},recordingMs:6000,resultObservedMs:5000,
  stepTimes:[{kind:'click',startMs:500,actionMs:1000,readyMs:1100}],cursorMode:'presentation',viewport:{width:1000,height:500},
  cursorPath:[{timeMs:0,x:.1,y:.1,action:'move'},{timeMs:1000,x:.2,y:.3,action:'click'},{timeMs:2000,x:.2,y:.3,action:'move'},
    {timeMs:3000,x:.7,y:.6,action:'move'},{timeMs:4000,x:.8,y:.6,action:'click'},{timeMs:6000,x:.8,y:.6,action:'move'}]}}];
captures.push({id:'fa83ea6c-1b03-4bee-9f14-c1b07121bc03',data:{kind:'http',action:'lookup',status:200,body:{},identifiers:{}}} as any);
const plan=storyboardSchema.parse({title:'Connected flow',scenes:['action','inspect','result'].map(id=>({id,title:id,durationSeconds:4,
  checks:[{type:'value',kind:'browser',action:'create',field:'status',equals:'processed'},...(id==='inspect'?[{type:'value',kind:'http',action:'lookup',equals:200}]:[])]}))});
const direction=directionSchema.parse({style:'system',cursor:{},system:{appearance:'inherit'},theme:{background:'#eee',surface:'#fafafa',foreground:'#112233',accent:'#234c6d'}});
const app={id:'app',type:'browser',artifactId:bid,x:.1,y:.2,width:.8,height:.6};
const edits=()=>editPlanSchema.parse([
  {sceneId:'action',shots:[{durationSeconds:2,checkIndexes:[0],browserPhase:'action',cursor:{mode:'recorded'},stage:{entities:[app]}}]},
  {sceneId:'inspect',shots:[{durationSeconds:4,checkIndexes:[0,1],cursor:{mode:'guided',keyframes:[{timeSeconds:1,target:'inspect',action:'click'}]},
    camera:[{timeSeconds:0,x:.5,y:.5,zoom:1.5}],stage:{entities:[{...app,frozenAtMs:1950,x:.02,width:.3},
      {id:'inspect',type:'text',text:'Inspect captured evidence',x:.5,y:.3,width:.3,height:.1},
      {id:'detail',type:'text',text:'Captured result',x:.5,y:.5,width:.3,height:.1,revealOnClick:'inspect'}]}}]},
  {sceneId:'result',shots:[{durationSeconds:4,checkIndexes:[0],mediaStartSeconds:2,browserPhase:'result',cursor:{mode:'recorded'},stage:{entities:[app]}}]},
]);
const compose=(edit=edits())=>composeDemo(sid,vid,plan,verifyStoryboard(plan,captures),undefined,captures,edit,undefined,direction);

test('one cursor spans source telemetry and guided inspection with matching theme and click gates',()=>{
  const c=compose(),shot=c.scenes[1].shots![0],start=c.scenes[1].startFrame;
  expect(c.backend!.options.palette).toMatchObject({background:'#eeeeee',surface:'#fafafa',foreground:'#112233',api:'#234c6d',kafka:'#234c6d'});
  expect(clickRevealFrame(shot,start,24,'inspect')).toBe(start+24);
  expect(browserShotDelay(c.scenes[1],shot,24)).toBe(0);
  const target=stagePoint(c,start,start+24,'inspect');
  expect(presentationCursorAt(c,start+24)).toMatchObject({...target,pulse:1,mode:'guided'});
  for(const boundary of [start,c.scenes[2].startFrame]) {
    const a=presentationCursorAt(c,boundary-1)!,b=presentationCursorAt(c,boundary)!;
    expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeLessThan(15);
  }
});

test('rejects missing clicks, premature context frames and gaps in the returning source recording',()=>{
  const c=compose();c.scenes[1].shots![0].cursor={mode:'guided',keyframes:[{timeSeconds:1,target:'inspect',action:'move',offsetX:.5,offsetY:.5}]};
  expect(()=>validateCursorTracks(c)).toThrow('matching guided click');
  const future=edits();const entity=future[1].shots[0].stage!.entities[0];if(entity.type==='browser')entity.frozenAtMs=3000;
  expect(()=>compose(future)).toThrow('already been shown');
  const gap=edits();gap[2].shots[0].mediaStartSeconds=3;
  expect(()=>compose(gap)).toThrow('continue an earlier action');
});

test('rejects two action cutaways sharing one result return',()=>{
  const edit=edits();
  edit[1].shots[0].browserPhase='action';
  expect(()=>compose(edit)).toThrow('unmatched action');
});

test('rejects two result returns sharing one earlier action',()=>{
  const edit=edits();
  edit[1].shots[0].browserPhase='result';edit[1].shots[0].mediaStartSeconds=2;
  expect(()=>compose(edit)).toThrow('earlier action');
});

test('return cannot replay source footage from before its paired action ends',()=>{
  const edit=edits();edit[2].shots[0].mediaStartSeconds=1;
  expect(()=>compose(edit)).toThrow('continue an earlier action');
});

test('allows separate action/result pairs for the same recording',()=>{
  const repeatedPlan=storyboardSchema.parse({...plan,scenes:[...plan.scenes,...plan.scenes.map(scene=>({...scene,id:scene.id+'-again'}))]});
  const edit=edits();
  const repeatedEdit=editPlanSchema.parse([...edit,...edits().map(scene=>({...scene,sceneId:scene.sceneId+'-again'}))]);
  expect(()=>composeDemo(sid,vid,repeatedPlan,verifyStoryboard(repeatedPlan,captures),undefined,captures,repeatedEdit,undefined,direction)).not.toThrow();
});

test('off-screen targets retain their scene position during editorial exits',()=>{
  const c=compose(),shot=c.scenes[1].shots![0],start=c.scenes[1].startFrame;
  shot.stage!.entities.find(entity=>entity.id==='inspect')!.x=1.2;
  const point=stagePoint(c,start,start+24,'inspect');
  expect(point.x).toBeGreaterThan(c.width);
  expect(presentationCursorAt(c,start+24)).toMatchObject({...point,pulse:1});
});
