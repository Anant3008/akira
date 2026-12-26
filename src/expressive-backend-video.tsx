import { AbsoluteFill, Freeze, Sequence } from 'remotion';
import type { CSSProperties, ReactNode } from 'react';
import type { DemoComposition } from './composition.js';
import type { BackendTimeline } from './backend-timeline.js';
import { clickRevealFrame } from './presentation-cursor.js';
import { browserShotDelay } from './video-timing.js';
import { backendCaptionFrame } from './backend-timeline.js';
import { backendShots, evidenceRevealFrame, resolveBackendField, sceneEntityPose, smoothProgress, type BackendEntity, type EntityPose } from './backend-scene.js';
import { BackendSurface, Fields } from './backend-surfaces.js';
import { RecordedMedia } from './product-video.js';

type Scene = DemoComposition['scenes'][number];
type Shot = NonNullable<Scene['shots']>[number];
type Observation = BackendTimeline['observations'][number];
const mono = '"DejaVu Sans Mono", monospace';
const clock = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString().slice(11,23)+' UTC' : '';
const statusLabel = (status?: number) => status === 202 ? 'Accepted' : status === 200 ? 'OK' : status === 201 ? 'Created' : status === 204 ? 'No Content' : 'HTTP response';

function sourceColor(timeline: BackendTimeline, observation?: Observation) {
  const p = timeline.options.palette;
  return observation?.data.kind === 'http' ? p.api : observation?.data.kind === 'kafka' ? p.kafka : observation?.data.kind.startsWith('docker') ? p.docker : p.terminal;
}

function blendColor(a: string,b: string,t: number) {
  return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
}

function cameraAt(shot: Shot, seconds: number) {
  const initial = { timeSeconds: 0, x: .5, y: .5, zoom: 1 };
  const frames = shot.camera?.length ? (shot.camera[0].timeSeconds===0 ? shot.camera : [initial,...shot.camera]) : [initial];
  for(let i=1;i<frames.length;i++) if(seconds<=frames[i].timeSeconds) {
    const before=frames[i-1],after=frames[i], t=smoothProgress((seconds-before.timeSeconds)/(after.timeSeconds-before.timeSeconds));
    return { x:before.x+(after.x-before.x)*t,y:before.y+(after.y-before.y)*t,zoom:before.zoom+(after.zoom-before.zoom)*t };
  }
  return frames.at(-1)!;
}

function entityArtifact(entity: BackendEntity) { return entity.type==='field' ? entity.binding.artifactId : entity.type==='surface' ? entity.artifactId : undefined; }

function CompactSurface({ entity, observation, timeline, frame, accent }: { entity: Extract<BackendEntity,{type:'surface'}>; observation: Observation; timeline: BackendTimeline; frame: number; accent: string }) {
  const data=observation.data;
  const event=timeline.events.filter(e=>e.artifactId===observation.artifactId && e.frame<=frame).at(-1);
  const first=timeline.events.find(e=>e.artifactId===observation.artifactId && e.type==='lifecycle');
  const elapsed=frame-(first?.frame ?? event?.frame ?? frame);
  const visible=Boolean(event && event.type!=='request');
  if(entity.view==='exchange') return <div style={{width:1160,height:400,transform:`scale(${entity.width*1280/1160})`,transformOrigin:'top left',display:'flex',flexDirection:'column'}}>
    <BackendSurface data={data} event={event} visible={visible} elapsed={elapsed} palette={timeline.options.palette} />
  </div>;
  const fields=Object.fromEntries(Object.entries(data.body ?? data.fields ?? data.stdout ?? {}).filter(([key])=>!entity.omitFields.includes(key)));
  return <div style={{height:'100%',boxSizing:'border-box',padding:'16px 22px',display:'flex',flexDirection:'column',gap:10}}>
    <div style={{display:'flex',alignItems:'center',gap:12,fontSize:15,color:accent,fontFamily:mono}}>
      <span style={{width:7,height:7,borderRadius:8,background:accent}} />
      <span>{entity.view==='record' ? 'KAFKA RECORD' : entity.view==='log' ? 'WORKER LOG' : entity.view==='state' ? 'CONTAINER STATE' : entity.view==='lifecycle' ? 'RECORDED LIFECYCLE' : 'CAPTURED PAYLOAD'}</span>
    </div>
    <div style={{fontSize:18,color:timeline.options.palette.muted,overflowWrap:'anywhere'}}>{data.topic ?? data.container ?? (data.request ? `${data.request.method} ${data.request.path}` : data.action)}</div>
    {data.kind==='kafka' && <div style={{fontFamily:mono,fontSize:14,color:accent}}>Partition {data.partition ?? '—'} · Offset {visible ? data.offset ?? '—' : '…'}</div>}
    {visible && <div style={{flex:1,minHeight:0,overflow:'hidden',opacity:smoothProgress(elapsed/12),transform:`translateY(${10*(1-smoothProgress(elapsed/12))}px)`}}>
      {entity.view==='lifecycle' ? <div style={{display:'flex',flexDirection:'column',gap:8}}>
        {[...(data.events ?? [])].sort((a,b)=>a.timestampSeconds-b.timestampSeconds).filter((_,i)=>event?.lifecycleIndex===undefined || i<=event.lifecycleIndex).slice(-5).map((row,i)=><div key={i} style={{display:'flex',gap:24,fontFamily:mono,fontSize:entity.fontSize,borderBottom:`1px solid ${timeline.options.palette.foreground}18`,padding:'6px 0'}}>
          <span style={{color:timeline.options.palette.muted,fontSize:Math.min(entity.fontSize,18)}}>{clock(new Date(row.timestampSeconds*1000).toISOString())}</span><span style={{color:accent}}>{row.action}</span>
        </div>)}
      </div> : <>
        {data.kind==='http' && <div style={{fontSize:30,color:accent,marginBottom:12,fontFamily:mono}}>{data.status} {statusLabel(data.status)}</div>}
        <Fields fields={fields} accent={accent} size={entity.fontSize} palette={timeline.options.palette} />
      </>}
    </div>}
  </div>;
}

export function ExpressiveBackendStage({ composition, scene, shot, startFrame, frame }: { composition: DemoComposition; scene: Scene; shot: Shot; startFrame: number; frame: number }) {
  const timeline=composition.backend!, stage=shot.stage!, palette=timeline.options.palette;
  const seconds=(frame-startFrame)/composition.fps;
  const shots=backendShots(composition), index=shots.findIndex(s=>s.startFrame===startFrame);
  const previous=shots[index-1], previousStage=previous?.shot.stage;
  const transition=stage.transitionSeconds;
  const t=transition ? smoothProgress(seconds/transition) : 1;
  const poses=new Map(stage.entities.map(entity=>[entity.id,sceneEntityPose(entity,seconds,previousStage?.entities.find(e=>e.id===entity.id),previous?.shot.durationSeconds ?? 0,transition)]));
  const camera=cameraAt(shot,seconds), priorCamera=previousStage ? cameraAt(previous.shot,previous.shot.durationSeconds) : camera;
  const lens={x:priorCamera.x+(camera.x-priorCamera.x)*t,y:priorCamera.y+(camera.y-priorCamera.y)*t,zoom:priorCamera.zoom+(camera.zoom-priorCamera.zoom)*t};
  const seen=timeline.events.filter(e=>e.frame<=frame);
  const focal=timeline.observations.find(o=>o.artifactId===shot.focusArtifactId);
  const lastEvent=seen.filter(e=>shot.artifactIds.includes(e.artifactId)).at(-1);
  const visibleCaption=frame>=Math.max(backendCaptionFrame(timeline,scene,shot),startFrame+browserShotDelay(scene,shot,composition.fps));

  function renderEntity(entity: BackendEntity, pose: EntityPose, old?: BackendEntity, ghost=false): ReactNode {
    const id=entityArtifact(entity), observation=timeline.observations.find(o=>o.artifactId===id);
    const oldObservation=old && timeline.observations.find(o=>o.artifactId===entityArtifact(old));
    const accent=blendColor(oldObservation ? sourceColor(timeline,oldObservation) : sourceColor(timeline,observation),sourceColor(timeline,observation),t);
    const requestField=entity.type==='field' && entity.binding.path[0]==='request' || entity.type==='surface' && entity.view==='exchange';
    const reveal=Math.max(id ? evidenceRevealFrame(timeline,id,requestField) : -Infinity,clickRevealFrame(shot,startFrame,composition.fps,entity.revealOnClick));
    const priorAvailable=old?.type==='field' && evidenceRevealFrame(timeline,old.binding.artifactId,old.binding.path[0]==='request')<=frame;
    const available=frame>=reveal;
    const alpha=ghost ? 1-smoothProgress(seconds/Math.max(.01,Math.min(transition,.35))) : old ? 1 : smoothProgress(Math.max(0,seconds)/.45);
    const inspectionReady=frame>=clickRevealFrame(shot,startFrame,composition.fps,entity.revealOnClick);
    const proofAlpha=!inspectionReady ? 0 : id && !available && !priorAvailable ? 0 : id && available && !priorAvailable ? smoothProgress((frame-reveal)/10) : 1;
    const style: CSSProperties={position:'absolute',left:pose.x*1280,top:pose.y*720,width:pose.width*1280,height:pose.height*720,
      opacity:pose.opacity*alpha*proofAlpha,zIndex:entity.zIndex,transform:`rotate(${pose.rotation}deg) scale(${pose.scale})`,transformOrigin:'center',boxSizing:'border-box'};
    if(entity.type==='connector') {
      const link=timeline.links[entity.linkIndex], from=poses.get(entity.from)!,to=poses.get(entity.to)!;
      const fromX=(from.x+from.width/2)*1280,fromY=(from.y+from.height/2)*720,toX=(to.x+to.width/2)*1280,toY=(to.y+to.height/2)*720;
      const dx=toX-fromX,dy=toY-fromY;
      const edge=(pose:EntityPose)=>Math.min(dx===0 ? Infinity : pose.width*1280*pose.scale/2/Math.abs(dx),dy===0 ? Infinity : pose.height*720*pose.scale/2/Math.abs(dy));
      const startEdge=Number.isFinite(edge(from)) ? Math.min(.48,edge(from)) : 0,endEdge=Number.isFinite(edge(to)) ? Math.min(.48,edge(to)) : 0;
      const x1=fromX+dx*startEdge,y1=fromY+dy*startEdge,x2=toX-dx*endEdge,y2=toY-dy*endEdge;
      const progress=smoothProgress((frame-link.frame)/(composition.fps*.75));
      return <svg key={entity.id} width="1280" height="720" style={{position:'absolute',inset:0,zIndex:entity.zIndex,opacity:pose.opacity*alpha}}>
        <path d={`M${x1} ${y1} C${(x1+x2)/2} ${y1},${(x1+x2)/2} ${y2},${x2} ${y2}`} fill="none" stroke={frame>=link.frame ? palette.kafka : '#758ba744'} strokeWidth="2" strokeDasharray={frame>=link.frame ? undefined : '5 8'} />
        {frame>=link.frame && progress<1 && <circle cx={x1+(x2-x1)*progress} cy={y1+(y2-y1)*progress} r="6" fill={palette.kafka} />}
      </svg>;
    }
    if(entity.type==='browser') {
      const panel=composition.scenes.flatMap(s=>s.panels??[]).find(p=>p.id===entity.artifactId)!;
      return <div key={entity.id} style={{...style,background:palette.surface,border:`1px solid ${palette.foreground}25`,borderRadius:16,overflow:'hidden',boxShadow:`0 16px 40px ${palette.foreground}18`}}>
        {entity.frozenAtMs!==undefined ? <Freeze frame={Math.round(entity.frozenAtMs*composition.fps/1000)}><RecordedMedia panel={panel} /></Freeze> : <Sequence from={startFrame}><RecordedMedia panel={panel} trimSeconds={shot.mediaStartSeconds} /></Sequence>}
      </div>;
    }
    if(entity.type==='shape') return <div key={entity.id} style={{...style,background:entity.color,borderRadius:entity.radius}} />;
    if(entity.type==='text') return <div key={entity.id} style={{...style,fontSize:entity.fontSize,fontWeight:entity.weight,color:entity.color ?? palette.foreground,lineHeight:1.15,whiteSpace:'pre-wrap',overflow:'hidden'}}>{entity.text}</div>;
    if(entity.type==='service') {
      const node=timeline.nodes.find(n=>n.id===entity.nodeId)!;
      const observed=seen.filter(e=>e.nodeId===node.id).at(-1);
      const tone=palette[node.source==='http' ? 'api' : node.source==='kafka' ? 'kafka' : node.source==='docker' ? 'docker' : 'terminal'];
      return <div key={entity.id} style={{...style,border:`1px solid ${tone}70`,borderRadius:18,background:`${tone}10`,padding:'18px 22px',display:'flex',flexDirection:'column',justifyContent:'center',gap:10}}>
        <div style={{fontSize:14,color:tone,fontFamily:mono}}>{node.source.toUpperCase()}</div>
        <div style={{fontSize:28,fontWeight:600,lineHeight:1.1}}>{node.label}</div>
        <div style={{fontSize:13,color:palette.muted}}>{observed ? 'Captured evidence' : 'System component'}</div>
      </div>;
    }
    if(entity.type==='field') {
      const value=resolveBackendField(timeline,entity.binding);
      const padded=entity.treatment!=='plain';
      const animatedFont=old?.type==='field' ? old.fontSize+(entity.fontSize-old.fontSize)*t : entity.fontSize;
      const valueSize=Math.max(14,Math.min(animatedFont,(pose.width*1280-(padded?44:0))/Math.max(3,String(value).length*.61)));
      return <div key={entity.id} style={{...style,background:padded ? `linear-gradient(135deg,${accent}19,${palette.surface})` : undefined,
        border:padded ? `1px solid ${accent}75` : undefined,borderRadius:entity.treatment==='hero' ? 24 : 14,padding:padded ? '15px 20px' : 0,
        display:'flex',flexDirection:'column',justifyContent:'center',gap:entity.treatment==='hero' ? 16 : 8,boxShadow:padded ? '0 18px 45px #00000025' : undefined}}>
        <div style={{color:accent,fontFamily:mono,fontSize:old?.type==='field' ? (old.treatment==='hero' ? 18 : 13)+((entity.treatment==='hero' ? 18 : 13)-(old.treatment==='hero' ? 18 : 13))*t : entity.treatment==='hero' ? 18 : 13}}>{entity.label ?? entity.binding.path.at(-1)}</div>
        <div style={{fontFamily:mono,fontSize:valueSize,fontWeight:600,lineHeight:1.2,color:accent,overflowWrap:'anywhere'}}>{String(value)}</div>
      </div>;
    }
    return observation && <div key={entity.id} style={{...style,border:`1px solid ${palette.foreground}25`,background:palette.surface,borderRadius:20,overflow:'hidden',boxShadow:`0 18px 40px ${palette.foreground}18`}}>
      <CompactSurface entity={{...entity,width:pose.width,height:pose.height}} observation={observation} timeline={timeline} frame={ghost ? startFrame-1 : frame} accent={accent} />
    </div>;
  }

  const layers=(shot.layers ?? []).map((layer,i)=> {
    if(seconds<layer.startSeconds || seconds>=(layer.endSeconds ?? shot.durationSeconds)) return null;
    const kf=layer.keyframes;
    const points=kf?.length ? kf : [{timeSeconds:0,x:layer.x,y:layer.y,scale:1,opacity:layer.opacity}];
    let p=points.at(-1)!;
    for(let j=1;j<points.length;j++) if(seconds<=points[j].timeSeconds) {
      const before=points[j-1],after=points[j],blend=smoothProgress((seconds-before.timeSeconds)/(after.timeSeconds-before.timeSeconds));
      p={timeSeconds:seconds,x:before.x+(after.x-before.x)*blend,y:before.y+(after.y-before.y)*blend,scale:before.scale+(after.scale-before.scale)*blend,opacity:before.opacity+(after.opacity-before.opacity)*blend};break;
    }
    const style: CSSProperties={position:'absolute',left:p.x*1280,top:p.y*720,width:layer.width*1280,height:layer.height*720,opacity:p.opacity,transform:`rotate(${layer.rotation}deg) scale(${p.scale})`,overflow:'hidden'};
    if(layer.type==='text') return <div key={`layer-${i}`} style={{...style,fontSize:layer.fontSize,fontWeight:layer.weight,color:layer.color ?? palette.foreground,background:layer.background,padding:layer.background ? '12px 18px' : undefined,borderRadius:12,whiteSpace:'pre-wrap'}}>{layer.text}</div>;
    if(layer.type==='shape') return <div key={`layer-${i}`} style={{...style,background:layer.color,borderRadius:layer.radius}} />;
    const panel=scene.panels?.find(p=>p.id===layer.artifactId);
    return panel && <div key={`layer-${i}`} style={{...style,borderRadius:layer.radius}}><Sequence from={startFrame}><RecordedMedia panel={panel} trimSeconds={shot.mediaStartSeconds} /></Sequence></div>;
  });
  return <AbsoluteFill style={{background:palette.background,color:palette.foreground,fontFamily:timeline.options.appearance==='inherit' ? composition.direction?.theme.fontFamily : 'Arial,sans-serif'}}>
    <div style={{position:'absolute',inset:'100px 0 66px',overflow:'hidden'}}>
      <div style={{position:'absolute',width:1280,height:720,top:-100,isolation:'isolate',transform:`translate(${(.5-lens.x)*1280*lens.zoom}px,${(.5-lens.y)*720*lens.zoom}px) scale(${lens.zoom})`,transformOrigin:'640px 360px'}}>
        {previousStage && t<1 && previousStage.entities.filter(e=>e.type!=='connector' && !stage.entities.some(n=>n.id===e.id)).map(e=>renderEntity(e,sceneEntityPose(e,previous.shot.durationSeconds,undefined,0,0),undefined,true))}
        {[...stage.entities].sort((a,b)=>a.zIndex-b.zIndex).map(entity=>renderEntity(entity,poses.get(entity.id)!,previousStage?.entities.find(e=>e.id===entity.id)))}
        {layers}
      </div>
    </div>
    <div style={{position:'absolute',left:60,top:20,fontSize:14,color:palette.muted,letterSpacing:1}}>{scene.beat ? `${scene.beat.phase.toUpperCase()} · ${composition.title}` : composition.title}</div>
    <div style={{position:'absolute',left:60,top:48,right:60,fontFamily:timeline.options.appearance==='inherit' ? composition.direction?.theme.displayFamily : undefined,fontSize:40,letterSpacing:-1,fontWeight:600,lineHeight:1.1}}>{shot.title ?? scene.heading}</div>
    <div style={{position:'absolute',right:60,top:22,color:palette.muted,fontSize:12}}>{shot.cursor?.mode==='recorded' ? 'RECORDED BROWSER INTERACTION' : shot.cursor?.mode==='guided' ? 'GUIDED INSPECTION · CAPTURED EVIDENCE' : 'EVIDENCE REPLAY · EDITORIAL TIMING'}</div>
    {stage.map!=='hidden' && <div style={{position:'absolute',top:stage.map==='full' ? 100 : 94,right:60,left:stage.map==='full' ? 60 : undefined,display:'flex',gap:10,justifyContent:'flex-end'}}>
      {timeline.nodes.map(node=><div key={node.id} style={{padding:'5px 10px',borderRadius:6,border:'1px solid #ffffff22',color:seen.some(e=>e.nodeId===node.id) ? palette.foreground : palette.muted,fontSize:stage.map==='full' ? 16 : 11,flex:stage.map==='full' ? 1 : undefined}}>{node.label}</div>)}
    </div>}
    <div style={{position:'absolute',left:60,right:60,bottom:22,display:'flex',gap:20,alignItems:'center',fontSize:15,color:palette.muted}}>
      <span style={{width:6,height:6,borderRadius:9,background:sourceColor(timeline,focal)}} />
      <span style={{maxWidth:850}}>{visibleCaption ? shot.caption : shot.subtitle ?? 'Following the captured evidence'}</span>
      <span style={{marginLeft:'auto',fontSize:11,fontFamily:mono}}>{lastEvent?.sourceTime ? `Source ${clock(lastEvent.sourceTime)}` : lastEvent?.observedAt ? `Captured ${clock(lastEvent.observedAt)}` : ''}</span>
    </div>
    {composition.outcome==='partial' && <div style={{position:'absolute',left:60,bottom:4,fontSize:12,color:palette.kafka}}>Partial demo · {composition.scenes.length} of {composition.totalScenes} scenes verified</div>}
  </AbsoluteFill>;
}
