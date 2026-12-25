import { AbsoluteFill, Audio, Sequence, Composition, Easing, Freeze, Img, interpolate, OffthreadVideo, registerRoot, Series, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { PresentationCursor } from './presentation-cursor-video.js';
import { SystemStage } from './system-video.js';
import { ProductBookend, ProductShot } from './product-video.js';
import type { DemoComposition } from './composition.js';
import { browserFrameName, browserVideoName } from './media.js';
import { Architecture } from './architecture-video.js';
import { BackendEvidence } from './backend-video.js';
import { browserShotDelay } from './video-timing.js';

type EvidencePanel = NonNullable<DemoComposition['scenes'][number]['panels']>[number];
type Shot = NonNullable<DemoComposition['scenes'][number]['shots']>[number];
const sources = {
  browser: { name: 'Browser', tone: '#9ce3d0' },
  terminal: { name: 'Terminal', tone: '#c9ed92' },
  http: { name: 'HTTP exchange', tone: '#f1c78d' },
  docker: { name: 'Docker', tone: '#9fc9ff' },
  kafka: { name: 'Kafka', tone: '#dab6fa' },
};

function SourcePanel({ panel, progress, highlights, trimSeconds = 0 }: { panel: EvidencePanel; progress: number; highlights: string[]; trimSeconds?: number }) {
  const source = sources[panel.source];
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const index = Math.min(panel.frameCount - 1, Math.floor(progress * panel.frameCount));
  const hasImage = panel.source === 'browser' && panel.frameCount > 0;
  const videoFrames = Math.max(1, Math.floor((panel.recordingMs ?? 0) * fps / 1000) - Math.round(trimSeconds * fps));
  const mediaStyle = { width: '100%', height: '100%', objectFit: 'contain' as const };
  return <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, minHeight: 0,
    overflow: 'hidden', background: '#131e29', border: '1px solid #304355', borderRadius: 12 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '11px 16px',
      background: '#1b2a39', borderBottom: '1px solid #304355', fontSize: 15 }}>
      <strong style={{ color: source.tone }}>{source.name}</strong>
      <span style={{ color: '#bdd0df', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {panel.recordingMs ? 'Recorded browser video' : hasImage ? `Captured state ${index + 1} / ${panel.frameCount}` : panel.detail}
      </span>
    </div>
    <div style={{ fontFamily: 'monospace', fontSize: 18, padding: '12px 16px', color: '#e5edf6',
      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{panel.title}</div>
    {panel.recordingMs || hasImage ? <div style={{ flex: 1, minHeight: 0, background: '#0c141d', padding: '0 8px 8px' }}>
      {panel.recordingMs ? <Freeze active={frame >= videoFrames} frame={videoFrames - 1}>
        <OffthreadVideo src={staticFile(browserVideoName(panel.id))} trimBefore={Math.round(trimSeconds * fps)} muted style={mediaStyle} />
      </Freeze> : <Img src={staticFile(browserFrameName(panel.id, index))} style={mediaStyle} />}
    </div> : <BackendEvidence panel={panel} tone={source.tone} highlights={highlights} />}
  </div>;
}

function EvidenceScene({ scene, shot, label, title }: {
  scene: DemoComposition['scenes'][number]; shot?: Shot; label: string; title: string;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const duration = shot?.durationInFrames ?? scene.durationInFrames;
  const progress = (frame + 1) / duration;
  const rows = shot ? shot.checkIndexes.map((index) => scene.rows[index]) : scene.rows;
  const allPanels = (scene.panels ?? []).filter((panel) => !shot || shot.artifactIds.includes(panel.id));
  const priority = (panel: EvidencePanel) => panel.id === shot?.focusArtifactId ? 2 : Number(panel.source === 'browser');
  allPanels.sort((left, right) => priority(right) - priority(left));
  const pages = Math.ceil(allPanels.length / 3);
  const page = Math.min(pages - 1, Math.floor((frame / duration) * pages));
  const panels = allPanels.slice(Math.max(0, page) * 3, Math.max(0, page) * 3 + 3);
  const hasFocus = panels[0]?.source === 'browser' || Boolean(shot?.focusArtifactId);
  const links = rows.filter((row) => row.artifactIds.length > 1);
  const browserDelay = shot ? browserShotDelay(scene, shot, fps) : 0;
  const showResult = frame >= browserDelay;
  const revealComparison = panels[0]?.source === 'browser' && panels.length > 1 && browserDelay > 0 && duration - browserDelay >= fps;
  const comparison = revealComparison ? interpolate(frame, [browserDelay, browserDelay + Math.round(fps * 0.5)], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic),
  }) : 1;
  const entranceFrames = Math.max(1, Math.min(Math.round(fps * 0.35), Math.floor(duration / 4)));
  const entrance = shot?.motion === 'cut' || !shot ? 1 : interpolate(frame, [0, entranceFrames], [0, 1], {
    easing: Easing.out(Easing.cubic), extrapolateRight: 'clamp',
  });
  const translate = shot?.motion === 'slide' ? 72 * (1 - entrance) : 0;
  const scale = shot?.motion === 'zoom' ? 0.94 + 0.06 * entrance : 1;
  const headline = panels[0] ? sources[panels[0].source].name : scene.heading;
  const spotlight = shot?.layout === 'spotlight' && panels.length === 1;
  const featured = shot ? scene.rows[shot.captionCheckIndex ?? shot.checkIndexes[0]] : rows[0];
  return <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 20% 0%, #263a4a 0%, #101823 60%)', color: '#eef3f8', fontFamily: 'sans-serif', padding: '28px 44px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 19, color: '#9ce3d0' }}>
      <span>Akira</span><span>{label}</span>
    </div>
    <div style={{ color: '#b5c7d6', fontSize: 16, marginTop: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
    <h1 style={{ fontSize: 40, margin: '4px 0 12px', fontWeight: 600 }}>{headline}</h1>
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', opacity: shot?.motion === 'wipe' ? 1 : entrance,
      clipPath: shot?.motion === 'wipe' ? `inset(0 ${(1 - entrance) * 100}% 0 0)` : undefined,
      transform: `translateX(${translate}px) scale(${scale})` }}>
    {panels.length ? <div style={{ flex: 1, minHeight: 0, display: 'grid', gap: 18 * comparison,
      gridTemplateColumns: spotlight ? '0.85fr 1.15fr' : revealComparison ? `minmax(0, ${1.7 + 2 * (1 - comparison)}fr) minmax(0, ${comparison}fr)` : hasFocus && panels.length > 1 ? '1.7fr 1fr' : `repeat(${panels.length}, minmax(0, 1fr))`,
      gridTemplateRows: hasFocus && panels.length === 3 ? '1fr 1fr' : '1fr' }}>
      {spotlight && <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0, padding: '24px 12px' }}>
        <div style={{ color: '#b5c7d6', fontSize: 22, overflowWrap: 'anywhere' }}>{featured.label}</div>
        <div style={{ color: sources[panels[0].source].tone, fontSize: featured.value.length > 32 ? 33 : featured.value.length > 16 ? 49 : 72,
          fontWeight: 700, lineHeight: 1.1, marginTop: 16, overflowWrap: 'anywhere', display: '-webkit-box',
          WebkitBoxOrient: 'vertical', WebkitLineClamp: 4, overflow: 'hidden' }}>{featured.value}</div>
      </div>}
      {panels.map((panel, i) => <div key={panel.id} style={{ minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', opacity: i === 0 ? 1 : comparison,
        ...(hasFocus && panels.length === 3 && i === 0 && { gridRow: 'span 2' }) }}>
        <SourcePanel panel={panel} progress={progress} trimSeconds={shot?.mediaStartSeconds} highlights={rows.filter((row) => row.artifactIds.includes(panel.id)).map((row) => row.value)} />
      </div>)}
    </div> : <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      {rows.map((row, index) => <div key={index} style={{ minWidth: 0, backgroundColor: '#1b2428',
        borderLeft: '3px solid #93e1cc', padding: '10px 16px' }}>
        <div style={{ fontSize: 17, color: '#a9b9bb', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.label}</div>
        <div style={{ fontSize: 24, fontFamily: 'monospace', marginTop: 4, overflow: 'hidden',
          textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.value}</div>
      </div>)}
    </div>}
    {links.length > 0 && <div style={{ fontFamily: 'monospace', fontSize: 16, marginTop: 12, color: '#9ce3d0', opacity: showResult ? 1 : 0,
      overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>Shared identifier · {links.map((row) => row.value).join(' · ')}</div>}
    </div>
    {shot && <div style={{ marginTop: 14, padding: '12px 20px', minHeight: 64, flexShrink: 0,
      backgroundColor: '#0c141d', borderLeft: '4px solid #9ce3d0', fontSize: 23, lineHeight: 1.3 }}>
      <div style={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 3, overflow: 'hidden' }}>{showResult ? shot.caption : 'Recorded browser interaction.'}</div>
    </div>}
    <div style={{ marginTop: 16, height: 3, flexShrink: 0, backgroundColor: '#304355' }}>
      <div style={{ width: `${progress * 100}%`, height: 3, backgroundColor: '#9ce3d0' }} />
    </div>
  </AbsoluteFill>;
}

function DemoAudio({ composition }: { composition: DemoComposition }) {
  return <>{composition.direction?.audio && <Audio src={staticFile(`${composition.direction?.audio.artifactId}-audio.wav`)}
        volume={frame => composition.direction!.audio!.volume * Math.min(1, frame / 12, (composition.durationInFrames - frame) / 24)} />}
      {composition.direction?.effects?.map((effect, index) => <Sequence key={`effect-${index}`} from={Math.round(effect.atSeconds * composition.fps)} durationInFrames={Math.max(1, Math.round(effect.durationSeconds * composition.fps))}>
        <Audio src={staticFile(`${effect.artifactId}-audio.wav`)} trimBefore={Math.round(effect.startSeconds * composition.fps)} volume={effect.volume} />
      </Sequence>)}</>;
}

function DemoContent({ composition }: { composition: DemoComposition }) {
  if (composition.backend && composition.direction?.style === 'system') return <AbsoluteFill><DemoAudio composition={composition} /><SystemStage composition={composition} />{composition.overview && <Sequence from={composition.opening?.durationInFrames ?? 0} durationInFrames={composition.overview.durationInFrames}><Architecture overview={composition.overview} label="Project overview" /></Sequence>}</AbsoluteFill>;
  if (composition.direction?.style === 'product') {
    const closingStart = composition.durationInFrames - (composition.closing?.durationInFrames ?? 0);
    return <AbsoluteFill style={{ background: composition.direction.theme.background }}>
      <DemoAudio composition={composition} />
      {composition.opening && <Sequence durationInFrames={composition.opening.durationInFrames + 10}><ProductBookend composition={composition} /></Sequence>}
      {composition.overview && <Sequence from={composition.opening?.durationInFrames ?? 0} durationInFrames={composition.overview.durationInFrames}><Architecture overview={composition.overview} label="Project overview" /></Sequence>}
      {composition.scenes.flatMap(scene => {
        let start = scene.startFrame;
        return (scene.shots ?? []).map((shot, index) => {
          const from = start;
          start += shot.durationInFrames;
          return <Sequence key={`${scene.id}-${index}`} from={from} durationInFrames={Math.min(shot.durationInFrames + 10, composition.durationInFrames - from)}>
            {shot.layout === 'system' && composition.backend ? <Sequence from={-from}><SystemStage composition={composition} /></Sequence> : shot.layout === 'product' || scene.panels?.some(panel => panel.source === 'browser')
              ? <ProductShot scene={scene} shot={shot} composition={composition} />
              : <EvidenceScene scene={scene} shot={shot} label="" title={composition.title} />}
          </Sequence>;
        });
      })}
      {composition.closing && <Sequence from={closingStart} durationInFrames={composition.closing.durationInFrames}><ProductBookend composition={composition} closing /></Sequence>}
    </AbsoluteFill>;
  }
  const label = composition.outcome === 'partial'
    ? `Partial demo · ${composition.scenes.length} of ${composition.totalScenes} scenes verified`
    : 'Verified demo';
  const overview = composition.overview;
  return <AbsoluteFill><DemoAudio composition={composition} /><Series>{composition.opening && <Series.Sequence durationInFrames={composition.opening.durationInFrames}>
    <StoryCard title={composition.title} detail={composition.opening.purpose} label={label} />
  </Series.Sequence>}{overview && <Series.Sequence durationInFrames={overview.durationInFrames}>
    <Architecture overview={overview} label={label} />
  </Series.Sequence>}{composition.scenes.map((scene) => (
    <Series.Sequence key={scene.id} durationInFrames={scene.durationInFrames}>
      {scene.shots ? <Series>{scene.shots.map((shot, index) => <Series.Sequence key={index} durationInFrames={shot.durationInFrames}>
        {shot.layout === 'system' && composition.backend ? <Sequence from={-(scene.startFrame + scene.shots!.slice(0, index).reduce((sum, prior) => sum + prior.durationInFrames, 0))}><SystemStage composition={composition} /></Sequence> : <EvidenceScene scene={scene} shot={shot} label={label} title={composition.title} />}
      </Series.Sequence>)}</Series> : <EvidenceScene scene={scene} label={label} title={composition.title} />}
    </Series.Sequence>
  ))}{composition.closing && <Series.Sequence durationInFrames={composition.closing.durationInFrames}>
    <StoryCard title={composition.closing.caption} detail={composition.title} label={label} closing />
  </Series.Sequence>}</Series></AbsoluteFill>;
}

function Demo({composition}:{composition:DemoComposition}) {
  return <AbsoluteFill><DemoContent composition={composition} /><PresentationCursor composition={composition} /></AbsoluteFill>;
}

function StoryCard({ title, detail, label, closing }: { title: string; detail?: string; label: string; closing?: boolean }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const reveal = interpolate(frame, [0, Math.round(fps * 0.35)], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateRight: 'clamp' });
  return <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 20% 10%, #263a4a 0%, #101823 65%)', color: '#eef3f8', fontFamily: 'sans-serif', padding: '44px 72px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 20, color: '#9ce3d0' }}><span>Akira</span><span>{label}</span></div>
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', opacity: reveal, transform: `translateY(${24 * (1 - reveal)}px)` }}>
      <div style={{ color: '#9ce3d0', fontSize: 23, marginBottom: 16 }}>{closing ? 'Verified outcome' : 'Technical walkthrough'}</div>
      <div style={{ fontSize: title.length > 70 ? 52 : 76, lineHeight: 1.08, fontWeight: 700, overflowWrap: 'anywhere', maxHeight: 300, overflow: 'hidden' }}>{title}</div>
      {detail && <div style={{ fontSize: 27, lineHeight: 1.4, color: '#c8d6e1', marginTop: 25, maxWidth: 1020 }}>{detail}</div>}
    </div>
  </AbsoluteFill>;
}

const preview: DemoComposition = {
  title: '', outcome: 'complete', totalScenes: 1, storyboardId: '', verificationId: '',
  fps: 24, width: 1280, height: 720, durationInFrames: 24, scenes: [],
};

registerRoot(() => <Composition id="AkiraDemo" component={Demo} defaultProps={{ composition: preview }}
  fps={preview.fps} width={preview.width} height={preview.height} durationInFrames={preview.durationInFrames}
  calculateMetadata={({ props }) => ({ durationInFrames: props.composition.durationInFrames })} />);
