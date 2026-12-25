import { backendStageSchema } from './backend-scene.js';
import type { DemoComposition } from './composition.js';
import { directionSchema, type DemoDirection } from './direction.js';

// Only visual CSS properties are retained; no page text or arbitrary CSS is exported.
export const capturedThemeSchema = directionSchema.shape.theme;
export function automaticDirection(captures: {id:string;data:Record<string,unknown>}[], used: Set<string>): DemoDirection {
  const selected=captures.filter(c=>used.has(c.id));
  const browser=selected.find(c=>c.data.kind==='browser' && c.data.visualTheme !== undefined && capturedThemeSchema.safeParse(c.data.visualTheme).success);
  const hasBackend=selected.some(c=>c.data.kind!=='browser');
  const theme=browser ? capturedThemeSchema.parse(browser.data.visualTheme) : undefined;
  return directionSchema.parse({style:hasBackend?'system':'product',...(theme && {theme}),
    ...(hasBackend && selected.some(c=>c.data.kind==='browser') && {system:{appearance:'inherit'}}),
    ...(hasBackend && {cursor:{}})});
}

export function automaticShots(seconds: number, rows: DemoComposition['scenes'][number]['rows'], panels: NonNullable<DemoComposition['scenes'][number]['panels']>) {
  const backendPanels = panels.filter(panel => panel.source !== 'browser');
    const focus = backendPanels.find(p=>rows.some(row=>row.artifactIds.length===1 && row.artifactIds[0]===p.id)) ?? backendPanels[0];
    return [{durationSeconds:seconds, checkIndexes:rows.map((_,i)=>i), mediaStartSeconds:0, browserPhase:'complete' as const,
          motion:'fade' as const, layout:focus ? 'system' as const : panels.some(p=>p.source==='browser') ? 'product' as const : 'evidence' as const,
          ...(focus && {focusArtifactId:focus.id, cursor:{mode:'guided' as const,keyframes:[
            {timeSeconds:0,target:'inspect',action:'move' as const,offsetX:.5,offsetY:.5},
            {timeSeconds:Math.min(.7,seconds/4),target:'inspect',action:'click' as const,offsetX:.5,offsetY:.5},
            {timeSeconds:seconds*.7,target:'evidence-'+focus.id.replaceAll('-','').slice(0,12),action:'move' as const,offsetX:.5,offsetY:.5}]},
            stage:backendStageSchema.parse({map:'compact',transitionSeconds:Math.min(.7,seconds),entities:[
              {id:'inspect',type:'text',text:`Inspect captured ${focus.source} evidence`,x:.07,y:.23,width:.86,height:.07,fontSize:24},
              {id:'evidence-'+focus.id.replaceAll('-','').slice(0,12),type:'surface',artifactId:focus.id,
                view:focus.source==='http'?'exchange':focus.source==='kafka'?'record':focus.observation?.kind==='docker_logs'?'log':focus.observation?.kind==='docker_events'?'lifecycle':focus.source==='docker'?'state':'payload',
                x:.05,y:.34,width:.90,height:.53,revealOnClick:'inspect'}]})})}];

}
