import { AbsoluteFill, Composition, registerRoot, Series, useCurrentFrame } from 'remotion';
import type { DemoComposition } from './composition.js';

function EvidenceScene({ scene, label, title }: {
  scene: DemoComposition['scenes'][number]; label: string; title: string;
}) {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ backgroundColor: '#101417', color: '#eef3f2', fontFamily: 'sans-serif', padding: '54px 68px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 21, color: '#93e1cc' }}>
      <span>Akira</span><span>{label}</span>
    </div>
    <div style={{ color: '#a9b9bb', fontSize: 18, marginTop: 35, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
      Demo objective · {title}
    </div>
    <h1 style={{ fontSize: 54, margin: '8px 0 25px', fontWeight: 600 }}>{scene.heading}</h1>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      {scene.rows.map((row, index) => <div key={index} style={{ minWidth: 0, backgroundColor: '#1b2428',
        borderLeft: '3px solid #93e1cc', padding: '10px 16px' }}>
        <div style={{ fontSize: 17, color: '#a9b9bb', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.label}</div>
        <div style={{ fontSize: 24, fontFamily: 'monospace', marginTop: 4, overflow: 'hidden',
          textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.value}</div>
      </div>)}
    </div>
    <div style={{ position: 'absolute', bottom: 41, left: 68, right: 68, height: 3, backgroundColor: '#2d3e41' }}>
      <div style={{ width: `${(frame + 1) / scene.durationInFrames * 100}%`, height: 3, backgroundColor: '#93e1cc' }} />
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
