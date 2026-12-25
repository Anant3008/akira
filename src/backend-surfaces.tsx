import { Easing, interpolate } from 'remotion';
import type { BackendTimeline } from './backend-timeline.js';
type Observation = BackendTimeline['observations'][number]['data'];
type Event = BackendTimeline['events'][number];
type Palette = BackendTimeline['options']['palette'];
const mono = '"DejaVu Sans Mono", monospace';
const ease = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const, easing: Easing.inOut(Easing.cubic) };
const ramp = (frame: number, from: number, duration = 14) => interpolate(frame, [from, from + duration], [0, 1], ease);
const clock = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString().slice(11, 23) + ' UTC' : undefined;
const statusText = (code?: number) => ({ 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 400: 'Bad Request', 404: 'Not Found', 500: 'Internal Server Error', 503: 'Service Unavailable' }[code ?? 0] ?? '');

export function Fields({ fields, accent, trace, size = 22, palette }: { fields: Record<string, unknown>; accent: string; trace?: string; size?: number; palette?: Palette }) {
  const entries = Object.entries(fields);
  return <div style={{ fontFamily: mono, fontSize: size, lineHeight: 1.65, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
    <div style={{ opacity: .5 }}>{'{'}</div>
    {entries.map(([key, value], index) => <div key={key} style={{ paddingLeft: 20 }}>
      <span style={{ color: palette?.muted ?? '#aebfd5' }}>{JSON.stringify(key)}</span><span style={{ opacity: .5 }}>{': '}</span>
      <span style={{ color: trace !== undefined && String(value) === trace ? accent : palette?.foreground ?? '#f0f5fd', background: trace !== undefined && String(value) === trace ? `${accent}18` : undefined,
        borderRadius: 4, padding: '2px 4px' }}>{JSON.stringify(value)}</span><span style={{ opacity: .4 }}>{index < entries.length - 1 ? ',' : ''}</span>
    </div>)}
    <div style={{ opacity: .5 }}>{'}'}</div>
  </div>;
}

function WindowBar({ title, right, accent, palette }: { title: string; right?: string; accent: string; palette: Palette }) {
  return <div style={{ height: 49, borderBottom: `1px solid ${palette.foreground}20`, display: 'flex', alignItems: 'center', padding: '0 21px', gap: 8, flexShrink: 0 }}>
    {[0,1,2].map(i => <span key={i} style={{ width: 7, height: 7, borderRadius: '50%', background: i === 0 ? accent : `${palette.foreground}30` }} />)}
    <span style={{ marginLeft: 12, fontSize: 16, color: palette.muted }}>{title}</span>
    <span style={{ marginLeft: 'auto', color: accent, fontFamily: mono, fontSize: 13 }}>{right}</span>
  </div>;
}

function HttpSurface({ data, reveal, elapsed, palette, trace }: { data: Observation; reveal: boolean; elapsed: number; palette: Palette; trace?: string }) {
  const accent = palette.api;
  const progress = ramp(elapsed, 0, 22);
  return <>
    <WindowBar title="HTTP exchange" right={data.action} accent={accent} palette={palette} />
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 86px 1fr', flex: 1, minHeight: 0, padding: '27px 30px' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ color: palette.muted, fontSize: 15, marginBottom: 17 }}>REQUEST</div>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 13 }}>
          <span style={{ background: `${accent}20`, color: accent, padding: '6px 11px', borderRadius: 6, fontFamily: mono, fontSize: 23, fontWeight: 700 }}>{data.request?.method ?? 'HTTP'}</span>
          <div style={{ paddingTop: 5, fontFamily: mono, fontSize: 24, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{data.request?.path ?? data.action}</div>
        </div>
        <div style={{ marginTop: 36, color: palette.muted, fontSize: 16 }}>Recorded request and filtered response</div>
        {data.startedAt && <div style={{ marginTop: 8, fontFamily: mono, fontSize: 14, color: palette.muted }}>{clock(data.startedAt)}</div>}
      </div>
      <div style={{ paddingTop: 70 }}><svg width="78" height="45" viewBox="0 0 78 45">
        <path d="M4 22 H68 M59 13 L69 22 L59 31" stroke={`${accent}50`} strokeWidth="2" fill="none" />
        <circle cx={8 + progress * 56} cy={22} r={4} fill={accent} opacity={reveal ? .4 : 1} />
      </svg></div>
      <div style={{ minWidth: 0, opacity: reveal ? ramp(elapsed, 0) : .2, transform: `translateY(${reveal ? 10 * (1 - ramp(elapsed, 0)) : 0}px)` }}>
        <div style={{ color: palette.muted, fontSize: 15, marginBottom: 17 }}>RESPONSE</div>
        {reveal ? <>
          <div style={{ color: data.status !== undefined && data.status >= 400 ? '#f7a78e' : accent, fontFamily: mono, fontSize: 34, fontWeight: 700, marginBottom: 14 }}>{data.status} <span style={{ fontSize: 23, fontWeight: 400 }}>{statusText(data.status)}</span></div>
          <Fields fields={data.body ?? {}} accent={accent} trace={trace} palette={palette} />
        </> : <div style={{ fontFamily: mono, fontSize: 22, paddingTop: 13 }}>…</div>}
      </div>
    </div>
  </>;
}

function KafkaSurface({ data, visible, elapsed, palette, trace }: { data: Observation; visible: boolean; elapsed: number; palette: Palette; trace?: string }) {
  const accent = palette.kafka;
  const reveal = visible ? ramp(elapsed, 0, 18) : 0;
  return <>
    <WindowBar title="Kafka record inspector" right={data.topic} accent={accent} palette={palette} />
    <div style={{ padding: '25px 30px', display: 'grid', gridTemplateColumns: '280px 1fr', gap: 34, flex: 1 }}>
      <div>
        <div style={{ color: palette.muted, fontSize: 15 }}>TOPIC</div>
        <div style={{ fontFamily: mono, fontSize: 25, color: accent, marginTop: 10, overflowWrap: 'anywhere' }}>{data.topic}</div>
        <div style={{ marginTop: 27, display: 'flex', gap: 12, fontSize: 16 }}>
          <span style={{ border: `1px solid ${accent}55`, borderRadius: 6, padding: '8px 12px' }}>Partition {data.partition ?? 'unavailable'}</span>
        </div>
        <div style={{ marginTop: 12, fontFamily: mono, color: palette.muted, fontSize: 16 }}>{visible ? `Offset ${data.offset ?? 'unavailable'}` : 'Offset …'}</div>
        <div style={{ marginTop: 32, color: palette.muted, fontSize: 14, lineHeight: 1.5 }}>One captured matching record</div>
      </div>
      <div style={{ position: 'relative', minWidth: 0 }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 33, height: 2, background: `${accent}35` }} />
        <div style={{ border: `1px solid ${accent}80`, borderRadius: 12, background: palette.background, padding: '16px 22px',
          opacity: reveal, transform: `translateX(${65 * (1 - reveal)}px)`, boxShadow: `0 10px 25px #00000030` }}>
          <div style={{ display: 'flex', alignItems: 'center', color: accent, marginBottom: 8, fontSize: 16 }}>
            <span>Record at offset {data.offset ?? 'unavailable'}</span><span style={{ marginLeft: 'auto', fontSize: 13 }}>Captured</span>
          </div>
          <Fields fields={data.fields ?? {}} accent={accent} trace={trace} palette={palette} size={22} />
        </div>
      </div>
    </div>
  </>;
}

function DockerSurface({ data, event, visible, elapsed, palette, trace }: { data: Observation; event?: Event; visible: boolean; elapsed: number; palette: Palette; trace?: string }) {
  const accent = palette.docker;
  const mode = data.kind === 'docker_inspect' ? 'Inspect' : data.kind === 'docker_logs' ? 'Logs' : 'Events';
  const reveal = visible ? ramp(elapsed, 0, 14) : 0;
  return <>
    <WindowBar title="Docker container" right={data.container} accent={accent} palette={palette} />
    <div style={{ display: 'grid', gridTemplateColumns: '255px 1fr', gap: 30, padding: '24px 30px', flex: 1, minHeight: 0 }}>
      <div style={{ borderRight: `1px solid ${palette.foreground}20`, paddingRight: 25 }}>
        <div style={{ color: palette.muted, fontSize: 15 }}>CONTAINER</div>
        <div style={{ fontSize: 24, fontWeight: 600, margin: '12px 0 24px', overflowWrap: 'anywhere' }}>{data.container}</div>
        {['Inspect', 'Logs', 'Events'].map(tab => <div key={tab} style={{ marginTop: 8, borderRadius: 7, padding: '9px 12px', fontSize: 17,
          background: tab === mode ? `${accent}20` : 'transparent', color: tab === mode ? accent : palette.muted }}>{tab}</div>)}
      </div>
      <div style={{ minWidth: 0, opacity: reveal, transform: `translateY(${12 * (1 - reveal)}px)` }}>
        {data.kind === 'docker_inspect' ? <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: data.fields?.running === true ? '#9ad4ae' : accent }} />
            <strong style={{ fontSize: 30 }}>{String(data.fields?.state ?? 'Observed state')}</strong><span style={{ color: palette.muted, fontSize: 15 }}>Snapshot</span>
          </div>
          <Fields fields={data.fields ?? {}} accent={accent} trace={trace} palette={palette} size={20} />
        </> : data.kind === 'docker_logs' ? <>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: palette.muted, fontSize: 14, marginBottom: 17 }}><span>Matching structured log</span><span>{data.stream}</span></div>
          <div style={{ borderLeft: `3px solid ${accent}`, background: palette.background, borderRadius: 8, padding: '15px 20px' }}><Fields fields={data.fields ?? {}} accent={accent} trace={trace} palette={palette} size={23} /></div>
        </> : <>
          <div style={{ fontSize: 15, color: palette.muted, marginBottom: 16 }}>Recorded lifecycle events</div>
          {[...(data.events ?? [])].sort((a,b) => a.timestampSeconds - b.timestampSeconds).filter((row, index) => event?.lifecycleIndex !== undefined ? index <= event.lifecycleIndex : !event?.sourceTime || row.timestampSeconds * 1000 <= Date.parse(event.sourceTime)).slice(-5).map((row, i) => <div key={i} style={{ display: 'flex', gap: 18, padding: '11px 14px', borderBottom: `1px solid ${palette.foreground}20`, fontFamily: mono, fontSize: 21 }}>
            <span style={{ color: palette.muted, fontSize: 16, paddingTop: 3 }}>{clock(new Date(row.timestampSeconds * 1000).toISOString())}</span><span style={{ color: accent }}>{row.action}</span>
          </div>)}
          {!data.events?.length && <div style={{ fontSize: 22 }}>No lifecycle events captured</div>}
        </>}
      </div>
    </div>
  </>;
}

function TerminalSurface({ data, visible, palette, trace }: { data: Observation; visible: boolean; palette: Palette; trace?: string }) {
  return <><WindowBar title="Captured command output" right={data.action} accent={palette.terminal} palette={palette} />
    <div style={{ padding: '28px 32px', fontFamily: mono, opacity: visible ? 1 : .2 }}>
      <div style={{ marginBottom: 20, fontSize: 17, color: palette.muted }}>Configured action · {data.action}</div>
      {visible && <><Fields fields={data.stdout ?? {}} accent={palette.terminal} trace={trace} palette={palette} size={25} /><div style={{ marginTop: 18, color: palette.terminal, fontSize: 17 }}>Exit code {data.exitCode}</div></>}
    </div></>;
}

export function BackendSurface({ data, event, visible, elapsed, palette, trace }: { data: Observation; event?: Event; visible: boolean; elapsed: number; palette: Palette; trace?: string }) {
  if (data.kind === 'http') return <HttpSurface data={data} reveal={event?.type === 'response'} elapsed={elapsed} palette={palette} trace={trace} />;
  if (data.kind === 'kafka') return <KafkaSurface data={data} visible={visible} elapsed={elapsed} palette={palette} trace={trace} />;
  if (data.kind.startsWith('docker')) return <DockerSurface data={data} event={event} visible={visible} elapsed={elapsed} palette={palette} trace={trace} />;
  return <TerminalSurface data={data} visible={visible} palette={palette} trace={trace} />;
}
