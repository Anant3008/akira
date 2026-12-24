import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { DemoComposition } from './composition.js';

type Panel = NonNullable<DemoComposition['scenes'][number]['panels']>[number];

function capturedFields(body: string): [string, string][] | null {
  try {
    const value: unknown = JSON.parse(body);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return Object.entries(value).map(([key, field]) => [key, typeof field === 'string' ? field : JSON.stringify(field)]);
  } catch { return null; }
}

export function BackendEvidence({ panel, tone, highlights }: { panel: Panel; tone: string; highlights: string[] }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fields = capturedFields(panel.body);
  const animate = (index: number) => interpolate(frame, [index * 3, index * 3 + Math.max(1, Math.round(fps * 0.3))], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic),
  });
  const isHighlighted = (value: string) => highlights.includes(value);
  const featured = panel.source === 'http' ? panel.detail : panel.source === 'kafka' ? fields?.find(([key]) => key === 'event')?.[1] :
    panel.source === 'docker' ? fields?.find(([key]) => key === 'status' || key === 'running')?.[1] : undefined;
  const heading = panel.source === 'http' ? 'Response' : panel.source === 'kafka' ? 'Captured message' :
    panel.source === 'docker' ? panel.detail || 'Container evidence' : 'Captured command output';
  return <div style={{ flex: 1, minHeight: 0, background: '#0c141d', padding: '14px 20px', overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 12 }}>
    {featured && <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, opacity: animate(0) }}>
      <span style={{ width: 9, height: 9, flexShrink: 0, borderRadius: 5, background: tone }} />
      <strong style={{ fontSize: featured.length > 20 ? 21 : 32, color: tone, overflowWrap: 'anywhere', minWidth: 0 }}>{featured}</strong>
    </div>}
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#a7baca', fontSize: 15, borderBottom: '1px solid #34475a', paddingBottom: 8 }}>
      <span>{heading}</span>{fields && <span>{fields.length} {fields.length === 1 ? 'field' : 'fields'}</span>}
    </div>
    {fields ? <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {fields.map(([key, value], index) => <div key={key} style={{ opacity: animate(index + 1), transform: `translateY(${8 * (1 - animate(index + 1))}px)`,
        borderRadius: 6, borderLeft: `3px solid ${isHighlighted(value) ? tone : '#34475a'}`, background: isHighlighted(value) ? '#1c303d' : '#15222e', padding: '9px 12px' }}>
        <div style={{ color: '#b3c4d1', fontSize: 15, overflowWrap: 'anywhere' }}>{key}</div>
        <div style={{ fontFamily: 'monospace', color: isHighlighted(value) ? tone : '#e4edf4', fontSize: value.length > 36 ? 17 : 22, lineHeight: 1.25, overflowWrap: 'anywhere', marginTop: 3 }}>{value}</div>
      </div>)}
      {fields.length === 0 && <span style={{ color: '#b3c4d1', fontSize: 18 }}>No public fields captured</span>}
    </div> : <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontFamily: 'monospace', fontSize: 19, color: '#d2dce6', overflowWrap: 'anywhere' }}>
      {panel.body.split('\n').filter(Boolean).map((line, index) => <div key={index} style={{ opacity: animate(index), borderLeft: `2px solid ${tone}`, padding: '4px 10px' }}>{line}</div>)}
    </div>}
  </div>;
}
