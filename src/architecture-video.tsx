import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import type { DemoComposition } from './composition.js';

export function Architecture({ overview, label }: { overview: NonNullable<DemoComposition['overview']>; label: string }) {
  const frame = useCurrentFrame();
  const { components, relationships, durationInFrames } = overview;
  const columns = Math.min(4, Math.ceil(Math.sqrt(components.length)));
  const rows = Math.ceil(components.length / columns);
  const width = 1144;
  const height = 360;
  const cellWidth = width / columns;
  const cellHeight = height / rows;
  const nodeWidth = Math.min(240, cellWidth - 32);
  const nodeHeight = Math.min(92, cellHeight - 26);
  const nodes = new Map(components.map((component, index) => {
    const row = Math.floor(index / columns);
    const column = row % 2 ? columns - 1 - index % columns : index % columns;
    return [component.id, { component, index, x: cellWidth * (column + 0.5), y: cellHeight * (row + 0.5) }];
  }));
  const introduction = Math.min(24, Math.floor(durationInFrames / 4));
  const edgeCount = Math.max(1, relationships.length);
  const edgeDuration = Math.max(1, (durationInFrames - introduction) / edgeCount);
  const activeIndex = frame < introduction ? -1 : Math.min(relationships.length - 1, Math.floor((frame - introduction) / edgeDuration));
  const active = relationships[activeIndex];
  const activeProgress = active ? Math.min(1, (frame - introduction - activeIndex * edgeDuration) / edgeDuration) : 0;
  const labelFor = (id: string) => nodes.get(id)?.component.label ?? id;
  return <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 15% 0%, #263a4a 0%, #101823 65%)', color: '#eef3f8', fontFamily: 'sans-serif', padding: '30px 68px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#9ce3d0', fontSize: 19 }}><span>Akira</span><span>{label}</span></div>
    <h1 style={{ fontSize: 42, margin: '14px 0 4px' }}>Project architecture</h1>
    <div style={{ fontSize: 18, color: '#e4bd82' }}>Inferred from repository analysis</div>
    <div style={{ fontSize: 20, margin: '10px 0 4px', lineHeight: 1.35, minHeight: 54 }}>{overview.purpose}</div>
    <div style={{ position: 'relative', width, height, flexShrink: 0 }}>
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
        <defs><marker id="arrow" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0 0 L9 4.5 L0 9 Z" fill="#9ce3d0" /></marker></defs>
        {relationships.map((relation, index) => {
          const from = nodes.get(relation.from);
          const to = nodes.get(relation.to);
          if (!from || !to) return null;
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const boundary = Math.min(dx === 0 ? Infinity : (nodeWidth / 2 + 8) / Math.abs(dx), dy === 0 ? Infinity : (nodeHeight / 2 + 8) / Math.abs(dy));
          const factor = Number.isFinite(boundary) ? boundary : 0;
          const x1 = from.x + dx * factor, y1 = from.y + dy * factor;
          const x2 = to.x - dx * factor, y2 = to.y - dy * factor;
          const current = index === activeIndex;
          return <g key={index} opacity={current ? 1 : index < activeIndex ? 0.65 : 0.25}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={current ? '#9ce3d0' : '#63869b'} strokeWidth={current ? 4 : 2} markerEnd="url(#arrow)" />
            {current && <circle cx={x1 + (x2 - x1) * activeProgress} cy={y1 + (y2 - y1) * activeProgress} r={7} fill="#e5fff7" />}
          </g>;
        })}
      </svg>
      {[...nodes.values()].map(({ component, index, x, y }) => {
        const reveal = interpolate(frame, [index * introduction / components.length, (index + 1) * introduction / components.length], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
        const focused = active && (active.from === component.id || active.to === component.id);
        return <div key={component.id} style={{ position: 'absolute', left: x - nodeWidth / 2, top: y - nodeHeight / 2,
          width: nodeWidth, height: nodeHeight, boxSizing: 'border-box', borderRadius: 13, border: `2px solid ${focused ? '#9ce3d0' : '#42576a'}`,
          background: focused ? '#24463f' : '#172634', display: 'flex', justifyContent: 'center', alignItems: 'center',
          textAlign: 'center', padding: 10, fontSize: component.label.length > 45 ? 16 : 22, fontWeight: 600,
          overflowWrap: 'anywhere', overflow: 'hidden', opacity: reveal, transform: `scale(${0.9 + 0.1 * reveal})` }}>
          <span>{component.label}</span>
        </div>;
      })}
    </div>
    <div style={{ background: '#142530', borderLeft: '4px solid #9ce3d0', padding: '12px 20px', fontSize: 22, minHeight: 62, marginTop: 8 }}>
      {active ? <><strong>{labelFor(active.from)} → {labelFor(active.to)}</strong><div style={{ color: '#9ce3d0', fontSize: 18, marginTop: 3 }}>{active.label}</div></> : `${components.length} source-cited components · ${relationships.length} relationships`}
    </div>
  </AbsoluteFill>;
}
