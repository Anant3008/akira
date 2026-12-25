import { z } from 'zod';
import type { DemoComposition } from './composition.js';
import { backendShots, sceneEntityPose, smoothProgress } from './backend-scene.js';

export const cursorOptionsSchema=z.strictObject({size:z.number().min(16).max(48).default(28),fill:z.string().regex(/^#[\da-fA-F]{6}$/).default('#ffffff'),stroke:z.string().regex(/^#[\da-fA-F]{6}$/).default('#234c6d')});
export const shotCursorSchema=z.discriminatedUnion('mode',[
  z.strictObject({mode:z.literal('recorded')}),
  z.strictObject({mode:z.literal('guided'),keyframes:z.array(z.strictObject({timeSeconds:z.number().min(0).max(120),
    target:z.string().optional(),x:z.number().min(0).max(1).optional(),y:z.number().min(0).max(1).optional(),
    action:z.enum(['move','click']).default('move'),offsetX:z.number().min(0).max(1).default(.5),offsetY:z.number().min(0).max(1).default(.5),
  }).refine(k=>Boolean(k.target)||(k.x!==undefined&&k.y!==undefined),'Cursor points need a target or coordinates.')).min(1).max(64)}),
]);

type Shot=NonNullable<DemoComposition['scenes'][number]['shots']>[number];
export function sampleCamera(shot:Shot,seconds:number) {
  const initial={timeSeconds:0,x:.5,y:.5,zoom:1};
  const points=shot.camera?.length ? (shot.camera[0].timeSeconds===0?shot.camera:[initial,...shot.camera]):[initial];
  for(let i=1;i<points.length;i++) if(seconds<=points[i].timeSeconds){const a=points[i-1],b=points[i],t=smoothProgress((seconds-a.timeSeconds)/(b.timeSeconds-a.timeSeconds));return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,zoom:a.zoom+(b.zoom-a.zoom)*t};}
  return points.at(-1)!;
}

export function stageCamera(composition:DemoComposition,startFrame:number,frame:number) {
  const shots=backendShots(composition),index=shots.findIndex(s=>s.startFrame===startFrame),current=shots[index],previous=shots[index-1];
  const seconds=(frame-startFrame)/composition.fps, camera=sampleCamera(current.shot,seconds);
  const prior=previous?.shot.stage?sampleCamera(previous.shot,previous.shot.durationSeconds):camera;
  const transition=current.shot.stage?.transitionSeconds??0,t=transition?smoothProgress(seconds/transition):1;
  return{x:prior.x+(camera.x-prior.x)*t,y:prior.y+(camera.y-prior.y)*t,zoom:prior.zoom+(camera.zoom-prior.zoom)*t};
}

export function stagePoint(composition:DemoComposition,startFrame:number,frame:number,id:string,offsetX=.5,offsetY=.5) {
  const shots=backendShots(composition),index=shots.findIndex(s=>s.startFrame===startFrame),current=shots[index],previous=shots[index-1];
  const entity=current.shot.stage?.entities.find(e=>e.id===id);
  if(!entity) throw new Error('Cursor target is absent from its stage.');
  const pose=sceneEntityPose(entity,(frame-startFrame)/composition.fps,previous?.shot.stage?.entities.find(e=>e.id===id),previous?.shot.durationSeconds??0,current.shot.stage!.transitionSeconds);
  const cx=(pose.x+pose.width/2)*1280,cy=(pose.y+pose.height/2)*720,dx=(offsetX-.5)*pose.width*1280*pose.scale,dy=(offsetY-.5)*pose.height*720*pose.scale,r=pose.rotation*Math.PI/180;
  const x=cx+dx*Math.cos(r)-dy*Math.sin(r),y=cy+dx*Math.sin(r)+dy*Math.cos(r),camera=stageCamera(composition,startFrame,frame);
  return{x:640+(x-640)*camera.zoom+(.5-camera.x)*1280*camera.zoom,y:360+(y-360)*camera.zoom+(.5-camera.y)*720*camera.zoom};
}

export function clickRevealFrame(shot:Shot,startFrame:number,fps:number,trigger?:string) {
  if(!trigger) return -Infinity;
  const point=shot.cursor?.mode==='guided'?shot.cursor.keyframes.find(k=>k.target===trigger&&k.action==='click'):undefined;
  return point?startFrame+Math.round(point.timeSeconds*fps):Infinity;
}

export function validateCursorTracks(composition:DemoComposition) {
  for(const {shot} of backendShots(composition)) {
    if(shot.cursor?.mode==='guided') {
      const points=shot.cursor.keyframes;
      if(points.some((p,i)=>p.timeSeconds>shot.durationSeconds||i>0&&p.timeSeconds<=points[i-1].timeSeconds)) throw new Error('Cursor keyframes must increase within the shot.');
      for(const point of points) if(point.target&&!shot.stage?.entities.some(e=>e.id===point.target)) throw new Error('Cursor targets must exist in the stage.');
    }
    for(const entity of shot.stage?.entities??[]) if(entity.revealOnClick&&!Number.isFinite(clickRevealFrame(shot,0,composition.fps,entity.revealOnClick))) throw new Error('Inspection reveals need a matching guided click.');
    if(shot.cursor?.mode==='recorded') {
      const panels=composition.scenes.flatMap(s=>s.panels??[]);
      if(!shot.artifactIds.some(id=>panels.some(p=>p.id===id&&p.cursorMode==='presentation'&&p.cursorPath?.length))) throw new Error('Recorded cursor playback requires presentation-mode cursor telemetry.');
    }
  }
}

export function presentationCursorAt(composition:DemoComposition,frame:number) {
  const shots=backendShots(composition),active=shots.find(s=>frame>=s.startFrame&&frame<s.startFrame+s.shot.durationInFrames);
  if(!composition.direction?.cursor||!active?.shot.cursor) return null;
  type Point={time:number;action:'move'|'click';recorded:boolean;position:(frame:number)=>{x:number;y:number}};
  const points:Point[]=[];
  for(const located of shots){
    const {shot,scene,startFrame}=located,cursor=shot.cursor;
    if(!cursor) continue;
    const clampFrame=(f:number)=>Math.max(startFrame,Math.min(startFrame+shot.durationInFrames-1,f));
    if(cursor.mode==='guided') for(const k of cursor.keyframes) points.push({time:startFrame/composition.fps+k.timeSeconds,action:k.action,recorded:false,
      position:f=>k.target?stagePoint(composition,startFrame,clampFrame(f),k.target,k.offsetX,k.offsetY):{x:k.x!*1280,y:k.y!*720}});
    else {
      const panel=scene.panels?.find(p=>p.source==='browser'&&shot.artifactIds.includes(p.id)&&p.cursorMode==='presentation');
      if(!panel?.cursorPath) continue;
      const trim=shot.mediaStartSeconds??0;
      const sourcePoints=panel.cursorPath.filter(p=>p.timeMs/1000>=trim&&p.timeMs/1000-trim<=shot.durationSeconds);
      const before=panel.cursorPath.filter(p=>p.timeMs/1000<trim).at(-1);
      if(before) sourcePoints.unshift({...before,timeMs:trim*1000,action:'move'});
      for(const p of sourcePoints) points.push({time:startFrame/composition.fps+p.timeMs/1000-trim,action:p.action,recorded:true,position:f=>{
        const local=clampFrame(f),entity=shot.stage?.entities.find(e=>e.type==='browser'&&e.artifactId===panel.id);
        let left=28,top=70,width=1224,height=606;
        if(entity){
          const previous=shots[shots.indexOf(located)-1];
          const pose=sceneEntityPose(entity,(local-startFrame)/composition.fps,previous?.shot.stage?.entities.find(e=>e.id===entity.id),previous?.shot.durationSeconds??0,shot.stage!.transitionSeconds);
          left=pose.x*1280;top=pose.y*720;width=pose.width*1280;height=pose.height*720;
        }
        const size=panel.viewport??{width:1152,height:648},scale=Math.min(width/size.width,height/size.height),imageW=size.width*scale,imageH=size.height*scale;
        let x=left+(width-imageW)/2+p.x*imageW,y=top+(height-imageH)/2+p.y*imageH;
        if(entity){const point=stagePoint(composition,startFrame,local,entity.id,(x-left)/width,(y-top)/height);x=point.x;y=point.y;}
        else {const camera=sampleCamera(shot,(local-startFrame)/composition.fps),tx=Math.max(50*(1-camera.zoom),Math.min(50*(camera.zoom-1),(.5-camera.x)*100*camera.zoom)),ty=Math.max(50*(1-camera.zoom),Math.min(50*(camera.zoom-1),(.5-camera.y)*100*camera.zoom));x=left+width/2+(x-left-width/2)*camera.zoom+tx/100*width;y=top+height/2+(y-top-height/2)*camera.zoom+ty/100*height;}
        return{x,y};
      }});
    }
  }
  points.sort((a,b)=>a.time-b.time);
  if(!points.length) return null;
  const time=frame/composition.fps;
  const before=points.filter(p=>p.time<=time).at(-1)??points[0],after=points.find(p=>p.time>time)??before;
  const a=before.position(frame),b=after.position(frame),raw=after.time===before.time?0:Math.max(0,Math.min(1,(time-before.time)/(after.time-before.time))),t=before.recorded&&after.recorded?raw:smoothProgress(raw);
  const arc=before.recorded&&after.recorded?0:Math.sin(Math.PI*t)*Math.min(30,Math.hypot(b.x-a.x,b.y-a.y)*.08);
  const click=points.filter(p=>p.action==='click'&&p.time<=time).at(-1);
  return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t-arc,pulse:click?Math.max(0,1-(time-click.time)/.32):0,mode:active.shot.cursor.mode};
}
