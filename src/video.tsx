import { AbsoluteFill, Composition, Freeze, Img, OffthreadVideo, registerRoot, Series, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { DemoComposition } from './composition.js';
import { browserFrameName, browserVideoName } from './media.js';

type EvidencePanel = NonNullable<DemoComposition['scenes'][number]['panels']>[number];
const sources = {
  browser: { name: 'Browser', tone: '#9ce3d0' },
  terminal: { name: 'Terminal', tone: '#c9ed92' },
  http: { name: 'HTTP exchange', tone: '#f1c78d' },
  docker: { name: 'Docker', tone: '#9fc9ff' },
  kafka: { name: 'Kafka', tone: '#dab6fa' },
};

function SourcePanel({ panel, progress }: { panel: EvidencePanel; progress: number }) {
  const source = sources[panel.source];
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const index = Math.min(panel.frameCount - 1, Math.floor(progress * panel.frameCount));
  const hasImage = panel.source === 'browser' && panel.frameCount > 0;
  const videoFrames = Math.max(1, Math.floor((panel.recordingMs ?? 0) * fps / 1000));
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
        <OffthreadVideo src={staticFile(browserVideoName(panel.id))} muted style={mediaStyle} />
      </Freeze> : <Img src={staticFile(browserFrameName(panel.id, index))} style={mediaStyle} />}
    </div> : <pre style={{ flex: 1, margin: 0, padding: '10px 16px', background: '#0c141d',
      fontFamily: 'monospace', fontSize: 19, lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', overflow: 'hidden',
      color: source.tone }}>{panel.body}</pre>}
  </div>;
}

function EvidenceScene({ scene, label, title }: {
  scene: DemoComposition['scenes'][number]; label: string; title: string;
}) {
  const frame = useCurrentFrame();
  const progress = (frame + 1) / scene.durationInFrames;
  const allPanels = [...(scene.panels ?? [])].sort((left, right) => Number(right.source === 'browser') - Number(left.source === 'browser'));
  const pages = Math.ceil(allPanels.length / 3);
  const page = Math.min(pages - 1, Math.floor((frame / scene.durationInFrames) * pages));
  const panels = allPanels.slice(Math.max(0, page) * 3, Math.max(0, page) * 3 + 3);
  const hasBrowser = panels[0]?.source === 'browser';
  const links = scene.rows.filter((row) => row.artifactIds.length > 1);
  return <AbsoluteFill style={{ backgroundColor: '#101823', color: '#eef3f8', fontFamily: 'sans-serif', padding: '32px 44px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 19, color: '#9ce3d0' }}>
      <span>Akira</span><span>{label}</span>
    </div>
    <div style={{ color: '#b5c7d6', fontSize: 16, marginTop: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
    <h1 style={{ fontSize: 39, margin: '5px 0 14px', fontWeight: 600 }}>{hasBrowser ? 'Browser walkthrough' : scene.heading}</h1>
    {panels.length ? <div style={{ flex: 1, minHeight: 0, display: 'grid', gap: 14,
      gridTemplateColumns: hasBrowser && panels.length > 1 ? '2.5fr 1fr' : `repeat(${panels.length}, minmax(0, 1fr))`,
      gridTemplateRows: hasBrowser && panels.length === 3 ? '1fr 1fr' : '1fr' }}>
      {panels.map((panel, i) => <div key={panel.id} style={{ minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column',
        ...(hasBrowser && panels.length === 3 && i === 0 && { gridRow: 'span 2' }) }}>
        <SourcePanel panel={panel} progress={progress} />
      </div>)}
    </div> : <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      {scene.rows.map((row, index) => <div key={index} style={{ minWidth: 0, backgroundColor: '#1b2428',
        borderLeft: '3px solid #93e1cc', padding: '10px 16px' }}>
        <div style={{ fontSize: 17, color: '#a9b9bb', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.label}</div>
        <div style={{ fontSize: 24, fontFamily: 'monospace', marginTop: 4, overflow: 'hidden',
          textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.value}</div>
      </div>)}
    </div>}
    {links.length > 0 && <div style={{ fontFamily: 'monospace', fontSize: 16, marginTop: 12, color: '#9ce3d0',
      overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>Shared identifier · {links.map((row) => row.value).join(' · ')}</div>}
    <div style={{ marginTop: 16, height: 3, flexShrink: 0, backgroundColor: '#304355' }}>
      <div style={{ width: `${progress * 100}%`, height: 3, backgroundColor: '#9ce3d0' }} />
    </div>
  </AbsoluteFill>;
}

function Demo({ composition }: { composition: DemoComposition }) {
  const label = composition.outcome === 'partial'
    ? `Partial demo · ${composition.scenes.length} of ${composition.totalScenes} scenes verified`
    : 'Verified demo';
  const overview = composition.overview;
  return <Series>{overview && <Series.Sequence durationInFrames={overview.durationInFrames}>
    <Architecture overview={overview} label={label} />
  </Series.Sequence>}{composition.scenes.map((scene) => (
    <Series.Sequence key={scene.id} durationInFrames={scene.durationInFrames}>
      <EvidenceScene scene={scene} label={label} title={composition.title} />
    </Series.Sequence>
  ))}</Series>;
}

function Architecture({ overview, label }: { overview: NonNullable<DemoComposition['overview']>; label: string }) {
  const labels = new Map(overview.components.map((component) => [component.id, component.label]));
  return <AbsoluteFill style={{ backgroundColor: '#101417', color: '#eef3f2', fontFamily: 'sans-serif', padding: '48px 68px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 21, color: '#93e1cc' }}>
      <span>Akira</span><span>{label}</span>
    </div>
    <h1 style={{ fontSize: 50, margin: '25px 0 2px' }}>Project architecture</h1>
    <div style={{ fontSize: 20, color: '#e4bd82', marginBottom: 18 }}>Inferred from repository analysis</div>
    <div style={{ fontSize: 20, marginBottom: 20 }}>{overview.purpose}</div>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 20 }}>
      <section style={{ minWidth: 0 }}>
        <h2 style={{ fontSize: 23, margin: '0 0 8px', color: '#93e1cc' }}>Components</h2>
        {overview.components.map((component) => <div key={component.id} title={component.label}
          style={{ fontSize: 18, lineHeight: '29px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {component.label}
        </div>)}
      </section>
      <section style={{ minWidth: 0 }}>
        <h2 style={{ fontSize: 23, margin: '0 0 8px', color: '#93e1cc' }}>Relationships</h2>
        {overview.relationships.map((relation, index) => <div key={index}
          style={{ fontSize: 17, lineHeight: '31px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {labels.get(relation.from)} → {labels.get(relation.to)} · {relation.label}
        </div>)}
      </section>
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
