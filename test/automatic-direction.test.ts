import {expect,test} from 'vitest';
import {composeDemo} from '../src/composition.js';
import {directionSchema} from '../src/direction.js';
import {storyboardSchema,verifyStoryboard} from '../src/storyboard.js';
const sid='fa83ea6c-1b03-4bee-9f14-c1b07121bd00',vid='fa83ea6c-1b03-4bee-9f14-c1b07121bd01';
const browserId='fa83ea6c-1b03-4bee-9f14-c1b07121bd02',httpId='fa83ea6c-1b03-4bee-9f14-c1b07121bd03';
const theme={background:'#e7e5df',surface:'#f9f8f3',foreground:'#142b3d',muted:'#52677a',accent:'#234c6d',fontFamily:'Arial',displayFamily:'Georgia'};
const captures=[{id:browserId,data:{kind:'browser',action:'view',identifiers:{},fields:{status:'ready'},recordingMs:2000,visualTheme:theme}},
 {id:httpId,data:{kind:'http',action:'lookup',identifiers:{},status:200,body:{}}}];
const plan=storyboardSchema.parse({title:'Automatic direction',scenes:[
 {id:'app',title:'App',durationSeconds:4,checks:[{type:'value',kind:'browser',action:'view',field:'status',equals:'ready'}]},
 {id:'api',title:'API',durationSeconds:4,checks:[{type:'value',kind:'http',action:'lookup',equals:200}]}]});
const compose=(sources=captures,direction?:ReturnType<typeof directionSchema.parse>)=>composeDemo(sid,vid,plan,verifyStoryboard(plan,sources),undefined,sources,undefined,undefined,direction);
test('omitted direction uses captured theme, product footage and verified protocol surface',()=>{
 const c=compose();expect(c.direction!.theme).toEqual(theme);
 expect(c.scenes[0].shots![0].layout).toBe('product');
 expect(c.backend!.options.palette).toMatchObject({background:theme.background,surface:theme.surface,api:theme.accent});
 expect(c.scenes[1].shots![0].stage!.entities).toContainEqual(expect.objectContaining({type:'surface',artifactId:httpId,view:'exchange',revealOnClick:'inspect'}));
 expect(c.scenes[1].shots![0].cursor!.mode).toBe('guided');
});
test('explicit direction preserves manual theme and disables generated stages',()=>{
 const manual=directionSchema.parse({style:'evidence',theme:{background:'#abcdef'}}),c=compose(captures,manual);
 expect(c.direction).toEqual(manual);expect(c.scenes[1].shots![0].stage).toBeUndefined();
});
test('old captures without visual metadata retain a usable fallback',()=>{
 const old=captures.map(c=>({...c,data:{...c.data,visualTheme:undefined}}));
 expect(()=>compose(old)).not.toThrow();expect(compose(old).direction!.theme.background).toBe('#eaf2ef');
});
test('theme inference ignores captures not used in verified scenes',()=>{
 const extra={id:'fa83ea6c-1b03-4bee-9f14-c1b07121bd04',data:{...captures[0].data,action:'unused',visualTheme:{...theme,background:'#ff0000'}}};
 expect(compose([extra,...captures]).direction!.theme).toEqual(theme);
});

test('a legacy browser capture does not mask a later captured theme',()=>{
 const legacy={id:'fa83ea6c-1b03-4bee-9f14-c1b07121bd04',data:{...captures[0].data,action:'legacy',visualTheme:undefined}};
 const expanded=storyboardSchema.parse({...plan,scenes:[{id:'legacy',title:'Legacy',durationSeconds:4,checks:[{type:'value',kind:'browser',action:'legacy',field:'status',equals:'ready'}]},...plan.scenes]});
 const sources=[legacy,...captures];
 const c=composeDemo(sid,vid,expanded,verifyStoryboard(expanded,sources),undefined,sources);
 expect(c.direction!.theme).toEqual(theme);
});
