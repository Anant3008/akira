import { useCurrentFrame } from 'remotion';
import type { DemoComposition } from './composition.js';
import { presentationCursorAt } from './presentation-cursor.js';

export function PresentationCursor({composition}:{composition:DemoComposition}) {
  const frame=useCurrentFrame(),point=presentationCursorAt(composition,frame),options=composition.direction?.cursor;
  if(!point||!options) return null;
  return <div style={{position:'absolute',left:point.x,top:point.y,zIndex:10000,pointerEvents:'none',filter:'drop-shadow(0 2px 2px #00000040)'}}>
    {point.pulse>0&&<div style={{position:'absolute',left:-14,top:-14,width:28,height:28,borderRadius:'50%',border:`2px solid ${options.stroke}`,opacity:point.pulse*.7,transform:`scale(${1+(1-point.pulse)*1.1})`}} />}
    <svg width={options.size} height={options.size*34/28} viewBox="0 0 28 34" style={{transform:`scale(${1-point.pulse*.12})`,transformOrigin:'3px 2px'}}>
      <path d="M3 2 L3 26 L9 20 L14 31 L19 29 L14 18 L24 18 Z" fill={options.fill} stroke={options.stroke} strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  </div>;
}
