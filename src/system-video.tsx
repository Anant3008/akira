import { AbsoluteFill, Easing, Freeze, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { BackendSurface } from './backend-surfaces.js';
import { ExpressiveBackendStage } from './expressive-backend-video.js';
import { ProductShot } from './product-video.js';
import type { CSSProperties } from 'react';
import type { DemoComposition } from './composition.js';
import { backendCaptionFrame } from './backend-timeline.js';
import type { BackendTimeline } from './backend-timeline.js';

const mono = '"DejaVu Sans Mono", monospace';
const ease = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const, easing: Easing.inOut(Easing.cubic) };
const ramp = (frame: number, from: number, duration = 14) => interpolate(frame, [from, from + duration], [0, 1], ease);
const clock = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString().slice(11, 23) + ' UTC' : undefined;
const statusText = (code?: number) => ({ 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 400: 'Bad Request', 404: 'Not Found', 500: 'Internal Server Error', 503: 'Service Unavailable' }[code ?? 0] ?? '');

export function SystemStage({ composition }: { composition: DemoComposition }) {
  const frame = useCurrentFrame();
  const timeline = composition.backend!;
  const { palette } = timeline.options;
  const fps = composition.fps;
  const closingStart = composition.durationInFrames - (composition.closing?.durationInFrames ?? 0);
  const opening = frame < (composition.opening?.durationInFrames ?? 0);
  const closing = Boolean(composition.closing) && frame >= closingStart;
  const currentScene = composition.scenes.find(s => frame >= s.startFrame && frame < s.startFrame + s.durationInFrames) ?? (closing ? composition.scenes.at(-1) : composition.scenes[0]);
  let shotStart = currentScene?.startFrame ?? 0;
  let shot = currentScene?.shots?.[0];
  for (const candidate of currentScene?.shots ?? []) {
    shot = candidate;
    if (frame < shotStart + candidate.durationInFrames) break;
    shotStart += candidate.durationInFrames;
  }
  if (!opening && !closing && currentScene && shot?.stage) return <ExpressiveBackendStage composition={composition} scene={currentScene} shot={shot} startFrame={shotStart} frame={frame} />;
  const selectedPanels = currentScene?.panels?.filter(panel => shot?.artifactIds.includes(panel.id)) ?? [];
  if (!opening && !closing && currentScene && shot && (selectedPanels.some(panel => panel.source === 'browser' && panel.id === shot.focusArtifactId) || selectedPanels.length > 0 && selectedPanels.every(panel => panel.source === 'browser'))) {
    return <Sequence from={shotStart}><ProductShot scene={currentScene} shot={shot} composition={composition} /></Sequence>;
  }
  const selected = new Set(shot?.artifactIds ?? []);
  const seen = timeline.events.filter(event => event.frame <= frame);
  const currentEvents = seen.filter(event => selected.has(event.artifactId) && event.frame >= shotStart);
  const firstNew = timeline.events.find(event => selected.has(event.artifactId) && event.frame >= shotStart);
  const artifactId = shot?.focusArtifactId ?? currentEvents.at(-1)?.artifactId ?? firstNew?.artifactId ?? shot?.artifactIds[0];
  const observation = timeline.observations.find(o => o.artifactId === artifactId);
  const event = seen.filter(event => event.artifactId === artifactId).at(-1);
  const node = timeline.nodes.find(n => n.artifactIds.includes(artifactId ?? ''));
  const accent = node ? palette[node.source === 'http' ? 'api' : node.source === 'kafka' ? 'kafka' : node.source === 'docker' ? 'docker' : 'terminal'] : palette.api;
  const currentLink = timeline.links.filter(link => link.frame <= frame).at(-1);
  const trace = currentLink ? String(currentLink.value) : observation?.data.identifiers && Object.values(observation.data.identifiers).map(String)[0];
  const nodeCount = timeline.nodes.length;
  const columns = Math.min(6, nodeCount);
  const rows = Math.ceil(nodeCount / columns);
  const cellWidth = 1160 / columns;
  const nodeWidth = Math.min(275, cellWidth - 32);
  const positions = new Map(timeline.nodes.map((n,index) => [n.id, { x: 60 + cellWidth * (index % columns + .5), y: 155 + Math.floor(index / columns) * 82 }]));
  const mapHeight = rows * 82;
  const top = 155 + mapHeight;
  const visible = Boolean(event) && event?.type !== 'request' && !opening;
  const captionVisible = Boolean(currentScene && shot && frame >= backendCaptionFrame(timeline, currentScene, shot));
  const firstLifecycle = observation?.data.kind === 'docker_events' ? timeline.events.find(e => e.artifactId === artifactId && e.type === 'lifecycle') : undefined;
  const elapsed = frame - (firstLifecycle?.frame ?? event?.frame ?? shotStart);
  const matchedSources = new Set(seen.filter(e => e.type !== 'request' && timeline.observations.find(o => o.artifactId === e.artifactId && Object.values(o.data.identifiers).some(value => String(value) === trace))).map(e => e.nodeId));
  const transitionStart = closing ? closingStart : opening ? 0 : shotStart;
  const transitioning = transitionStart > 0 && frame < transitionStart + 10;
  const entrance = transitioning ? ramp(frame, transitionStart, 10) : 1;
  const title = opening ? composition.direction?.openingTitle ?? composition.experiment?.specification.question ?? composition.title : closing ? composition.direction?.closingTitle ?? (composition.experiment ? 'What the experiment supports' : 'The result, connected.') : shot?.title ?? currentScene?.heading;
  const experiment = composition.experiment;
  const subtitle = opening ? composition.direction?.openingDetail ?? (experiment ? `${experiment.specification.workload.description} ${experiment.specification.workload.bounds}`.slice(0,240) : undefined)
    : closing ? composition.direction?.closingDetail ?? (experiment ? `${composition.closing?.caption ?? ''} Limit: ${experiment.specification.limitations[0]}`.slice(0,260) : undefined) : shot?.subtitle;
  const panelStyle: CSSProperties = { position: 'absolute', left: 60, right: 60, top, bottom: 78, borderRadius: 16, overflow: 'hidden',
    background: palette.surface, border: `1px solid ${palette.foreground}20`, boxShadow: '0 22px 60px #00000035', display: 'flex', flexDirection: 'column' };
  return <AbsoluteFill>
    {transitioning && <Freeze frame={transitionStart - 1}><SystemStage composition={composition} /></Freeze>}
    <AbsoluteFill style={{ background: palette.background, color: palette.foreground, fontFamily: timeline.options.appearance==='inherit' ? composition.direction?.theme.fontFamily : 'Arial, sans-serif', opacity: entrance }}>
    <div style={{ position: 'absolute', left: 60, top: 25, color: palette.muted, fontSize: 15, letterSpacing: 1.2 }}>{composition.title}</div>
    <div style={{ position: 'absolute', left: 60, top: 55, fontFamily:timeline.options.appearance==='inherit' ? composition.direction?.theme.displayFamily : undefined,fontSize: experiment && (title?.length ?? 0)>65 ? 26 : 37, maxWidth:1160, lineHeight:1.1, letterSpacing: -1.1, fontWeight: 600 }}>{title}</div>
    <div style={{ position: 'absolute', right: 60, top: 29, fontSize: 13, color: palette.muted }}>EVIDENCE REPLAY · EDITORIAL TIMING</div>
    <svg width="1280" height={top} style={{ position: 'absolute', inset: 0 }}>
      {timeline.links.map((link,index) => {
        const from = positions.get(link.from)!, to = positions.get(link.to)!;
        const progress = ramp(frame, link.frame, Math.round(fps * .75));
        const shown = frame >= link.frame;
        const x1 = from.x + Math.sign(to.x - from.x) * nodeWidth / 2, x2 = to.x - Math.sign(to.x - from.x) * nodeWidth / 2;
        return <g key={index} opacity={shown ? 1 : .18}>
          <path d={`M${x1} ${from.y} C${(x1+x2)/2} ${from.y},${(x1+x2)/2} ${to.y},${x2} ${to.y}`} fill="none" stroke={shown ? accent : palette.muted} strokeWidth="2" strokeDasharray={shown ? undefined : '4 6'} />
          {shown && progress < 1 && <g><circle cx={x1 + (x2-x1)*progress} cy={from.y + (to.y-from.y)*progress} r="12" fill={`${accent}22`} /><circle cx={x1 + (x2-x1)*progress} cy={from.y + (to.y-from.y)*progress} r="5" fill={accent} /></g>}
        </g>;
      })}
    </svg>
    {timeline.nodes.map(n => {
      const position = positions.get(n.id)!;
      const observed = seen.filter(event => event.nodeId === n.id).at(-1);
      const focused = node?.id === n.id && !opening;
      const tone = palette[n.source === 'http' ? 'api' : n.source === 'kafka' ? 'kafka' : n.source === 'docker' ? 'docker' : 'terminal'];
      const latest = observed && timeline.observations.find(o => o.artifactId === observed.artifactId)?.data;
      const label = latest?.kind === 'http' && observed?.type === 'response' ? `${latest.status} ${statusText(latest.status)}` : observed?.type === 'record' ? 'Record observed' : observed?.type === 'state' ? `Observed ${latest?.fields?.state ?? 'state'}` : observed?.type === 'log' ? 'Matching log captured' : observed?.type === 'lifecycle' ? 'Lifecycle captured' : observed ? 'Request captured' : n.source === 'http' ? 'HTTP service' : n.source === 'kafka' ? 'Kafka topic' : n.source === 'docker' ? 'Docker container' : 'Terminal action';
      return <div key={n.id} style={{ position: 'absolute', left: position.x - nodeWidth/2, top: position.y - 32, width: nodeWidth, height: 67,
        borderRadius: 12, border: `1px solid ${focused ? tone : observed ? tone + '65' : `${palette.foreground}25`}`, background: focused ? `${tone}16` : palette.background,
        padding: '9px 14px', boxSizing: 'border-box', opacity: observed || focused ? 1 : .5 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 19, fontWeight: 600 }}><span style={{ fontFamily: mono, color: tone, fontSize: 17 }}>{n.source === 'http' ? '{ }' : n.source === 'kafka' ? '≋' : n.source === 'docker' ? '▣' : '>_'}</span><span style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{n.label}</span></div>
        <div style={{ marginTop: 6, paddingLeft: 29, fontSize: 12, color: focused ? tone : palette.muted }}>{label}</div>
      </div>;
    })}
    {trace && matchedSources.size > 0 && <div style={{ position: 'absolute', left: 62, right: 62, top: top - 34, display: 'flex', alignItems: 'center', gap: 10, fontFamily: mono, fontSize: 14 }}>
      <span style={{ color: palette.muted }}>{currentLink?.field ?? 'Identifier'}</span><span style={{ color: accent, background: `${accent}14`, borderRadius: 5, padding: '3px 8px' }}>{trace}</span>
      <span style={{ marginLeft: 'auto', color: palette.muted, fontSize: 12 }}>Seen in {matchedSources.size} {matchedSources.size === 1 ? 'service' : 'services'}</span>
    </div>}
    {opening || closing ? <div style={{ ...panelStyle, justifyContent: 'center', padding: '28px 40px', boxSizing: 'border-box', background: `linear-gradient(115deg, ${palette.surface}, ${palette.background})` }}>
      <div style={{ color: accent, fontFamily: mono, fontSize: 18 }}>{opening ? (experiment ? 'Experiment setup.' : 'One request. A connected system.') : 'Captured from the running system.'}</div>
      <div style={{ fontSize: 45, lineHeight: 1.15, maxWidth: 940, marginTop: 20, letterSpacing: -1 }}>{subtitle ?? (opening ? 'Follow the request, the event, and the worker result.' : composition.closing?.caption)}</div>
      {closing && trace && <div style={{ marginTop: 28, fontFamily: mono, color: accent, fontSize: 22 }}>{currentLink?.field ?? 'Identifier'} = {trace}</div>}
    </div> : <div style={panelStyle}>
      {observation && <BackendSurface data={observation.data} event={event} visible={visible} elapsed={elapsed} palette={palette} trace={trace} />}
    </div>}
    <div style={{ position: 'absolute', left: 62, right: 62, bottom: 37, display: 'flex', alignItems: 'center', gap: 13, fontSize: 15 }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: accent }} />
      <span style={{ color: palette.muted }}>{currentLink && frame - currentLink.frame < fps * 3 ? `Correlated by ${currentLink.field} · ${currentLink.value}` : opening ? 'Actual captures. Presentation timing is compressed.' : closing ? composition.closing?.caption : captionVisible ? shot?.caption : subtitle ?? 'Replay of captured evidence'}</span>
      <span style={{ marginLeft: 'auto', fontFamily: mono, color: palette.muted, fontSize: 12 }}>{event?.sourceTime ? `Source ${clock(event.sourceTime)}` : observation?.data.startedAt ? `Captured ${clock(observation.data.startedAt)}` : ''}</span>
    </div>
    {composition.outcome === 'partial' && <div style={{ position: 'absolute', bottom: 9, left: 62, fontSize: 13, color: palette.kafka }}>Partial demo · {composition.scenes.length} of {composition.totalScenes} scenes verified</div>}
  </AbsoluteFill></AbsoluteFill>;
}
