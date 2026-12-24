import { AbsoluteFill, Easing, Freeze, Img, interpolate, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { CSSProperties } from 'react';
import type { DemoComposition } from './composition.js';
import { directionSchema } from './direction.js';
import { browserFrameName, browserVideoName } from './media.js';
import { browserShotDelay } from './video-timing.js';

type Scene = DemoComposition['scenes'][number];
type Shot = NonNullable<Scene['shots']>[number];
type Panel = NonNullable<Scene['panels']>[number];
const easing = Easing.inOut(Easing.cubic);
const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const, easing };

function keyframeValue<T extends { timeSeconds: number }>(frames: T[], key: keyof T, seconds: number): number {
  if (frames.length === 1) return Number(frames[0][key]);
  return interpolate(seconds, frames.map(f => f.timeSeconds), frames.map(f => Number(f[key])), clamp);
}

export function RecordedMedia({ panel, trimSeconds = 0, style }: { panel: Panel; trimSeconds?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const trim = Math.round(trimSeconds * fps);
  const length = Math.max(1, Math.floor((panel.recordingMs ?? 0) * fps / 1000) - trim);
  const mediaStyle: CSSProperties = { width: '100%', height: '100%', objectFit: 'contain', ...style };
  return panel.recordingMs ? <Freeze active={frame >= length} frame={length - 1}>
    <OffthreadVideo src={staticFile(browserVideoName(panel.id))} trimBefore={trim} muted style={mediaStyle} />
  </Freeze> : panel.frameCount ? <Img src={staticFile(browserFrameName(panel.id, 0))} style={mediaStyle} /> : null;
}

export function ProductShot({ scene, shot, composition }: { scene: Scene; shot: Shot; composition: DemoComposition }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const seconds = frame / fps;
  const direction = composition.direction ?? directionSchema.parse({});
  const { theme } = direction;
  const panel = scene.panels?.find(p => p.source === 'browser' && shot.artifactIds.includes(p.id) && p.id === shot.focusArtifactId) ?? scene.panels?.find(p => p.source === 'browser' && shot.artifactIds.includes(p.id));
  const result = frame >= browserShotDelay(scene, shot, fps);
  const enter = shot.motion === 'cut' ? 1 : interpolate(frame, [0, 9], [0, 1], clamp);
  const camera = shot.camera ?? [{ timeSeconds: 0, x: 0.5, y: 0.5, zoom: 1 }];
  const zoom = keyframeValue(camera, 'zoom', seconds);
  // Keep the recording inside the media viewport even near its edges.
  const focusX = keyframeValue(camera, 'x', seconds);
  const focusY = keyframeValue(camera, 'y', seconds);
  const translateX = Math.max(50 * (1 - zoom), Math.min(50 * (zoom - 1), (0.5 - focusX) * 100 * zoom));
  const translateY = Math.max(50 * (1 - zoom), Math.min(50 * (zoom - 1), (0.5 - focusY) * 100 * zoom));
  return <AbsoluteFill style={{ background: theme.background, color: theme.foreground, fontFamily: theme.fontFamily,
    opacity: enter, transform: shot.motion === 'slide' ? `translateX(${(1 - enter) * 42}px)` : undefined,
    clipPath: shot.motion === 'wipe' ? `inset(0 ${(1 - enter) * 100}% 0 0)` : undefined }}>
    <div style={{ position: 'absolute', left: 36, top: 18, right: 36, display: 'flex', alignItems: 'baseline', gap: 22 }}>
      <div style={{ fontFamily: theme.displayFamily, fontSize: 33, letterSpacing: -1 }}>{shot.title ?? scene.heading}</div>
      <div style={{ marginLeft: 'auto', color: theme.muted, fontSize: 15 }}>{composition.title}</div>
    </div>
    <div style={{ position: 'absolute', left: 28, right: 28, top: 70, bottom: 44, overflow: 'hidden', borderRadius: 18,
      background: '#ffffff', boxShadow: `0 15px 45px ${theme.foreground}20`, border: `1px solid ${theme.foreground}18` }}>
      <AbsoluteFill style={{ transform: `translate(${translateX}%, ${translateY}%) scale(${zoom})` }}>
        {panel && <RecordedMedia panel={panel} trimSeconds={shot.mediaStartSeconds} />}
      </AbsoluteFill>
    </div>
    <div style={{ position: 'absolute', bottom: 13, left: 38, right: 38, display: 'flex', alignItems: 'center', gap: 12, fontSize: 17 }}>
      <span style={{ width: 6, height: 6, borderRadius: 10, background: theme.accent }} />
      <span>{result ? shot.caption : shot.subtitle ?? ''}</span>
      {composition.outcome === 'partial' && <span style={{ marginLeft: 'auto' }}>Partial demo</span>}
    </div>
    {(shot.layers ?? []).map((layer, index) => {
      if (seconds < layer.startSeconds || seconds >= (layer.endSeconds ?? shot.durationSeconds)) return null;
      const frames = layer.keyframes;
      const x = frames ? keyframeValue(frames, 'x', seconds) : layer.x;
      const y = frames ? keyframeValue(frames, 'y', seconds) : layer.y;
      const scale = frames ? keyframeValue(frames, 'scale', seconds) : 1;
      const opacity = frames ? keyframeValue(frames, 'opacity', seconds) : layer.opacity;
      const reveal = interpolate(seconds - layer.startSeconds, [0, 0.28], [0, 1], clamp);
      const style: CSSProperties = { position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`,
        width: `${layer.width * 100}%`, height: `${layer.height * 100}%`, opacity: opacity * reveal,
        transform: `translateY(${(1 - reveal) * 14}px) scale(${scale}) rotate(${layer.rotation}deg)`, overflow: 'hidden' };
      if (layer.type === 'shape') return <div key={index} style={{ ...style, background: layer.color, borderRadius: layer.radius }} />;
      if (layer.type === 'text') return <div key={index} style={{ ...style, fontSize: layer.fontSize, fontWeight: layer.weight,
        color: layer.color ?? theme.foreground, background: layer.background, padding: layer.background ? '12px 18px' : undefined,
        lineHeight: 1.14, borderRadius: 12, whiteSpace: 'pre-wrap' }}>{layer.text}</div>;
      const media = scene.panels?.find(p => p.id === layer.artifactId);
      return media && <div key={index} style={{ ...style, borderRadius: layer.radius }}><RecordedMedia panel={media} trimSeconds={shot.mediaStartSeconds} /></div>;
    })}
  </AbsoluteFill>;
}

export function ProductBookend({ composition, closing = false }: { composition: DemoComposition; closing?: boolean }) {
  const frame = useCurrentFrame();
  const direction = composition.direction ?? directionSchema.parse({});
  const { theme } = direction;
  const scenes = closing ? [...composition.scenes].reverse() : composition.scenes;
  const panel = scenes.flatMap(s => s.panels ?? []).find(p => p.source === 'browser');
  const progress = interpolate(frame, [0, 16], [0, 1], clamp);
  const title = closing ? direction.closingTitle ?? composition.closing?.caption : direction.openingTitle ?? composition.title;
  const detail = closing ? direction.closingDetail : direction.openingDetail ?? composition.opening?.purpose;
  return <AbsoluteFill style={{ background: theme.background, color: theme.foreground, fontFamily: theme.fontFamily }}>
    <div style={{ position: 'absolute', width: 840, height: 480, left: 540 - progress * 25, top: 120,
      transform: `rotate(-4deg) scale(${0.94 + progress * 0.06})`, borderRadius: 24, overflow: 'hidden',
      background: '#fff', boxShadow: `0 35px 90px ${theme.foreground}28`, opacity: closing ? progress : 1 }}>
      {panel && <Freeze frame={closing ? Math.max(0, Math.floor((panel.recordingMs ?? 1000) * composition.fps / 1000) - 1) : 0}><RecordedMedia panel={panel} /></Freeze>}
    </div>
    <div style={{ position: 'absolute', left: 60, top: 44, fontSize: 20, color: theme.accent }}>{composition.title}</div>
    <div style={{ position: 'absolute', left: 60, top: 205, width: 435, transform: `translateY(${25 * (1 - progress)}px)`, opacity: closing ? progress : 1 }}>
      <div style={{ fontFamily: theme.displayFamily, fontSize: title && title.length > 45 ? 58 : 76, lineHeight: 1.02, letterSpacing: -2 }}>{title}</div>
      {detail && <div style={{ marginTop: 24, fontSize: 23, color: theme.muted, lineHeight: 1.4, maxWidth: 410 }}>{detail}</div>}
      {composition.outcome === 'partial' && <div style={{ marginTop: 20 }}>Partial demo · {composition.scenes.length} of {composition.totalScenes} scenes</div>}
    </div>
    <div style={{ position: 'absolute', bottom: 40, left: 60, color: theme.muted, fontSize: 16 }}>{closing ? 'Shown in the app' : 'A closer look'}</div>
  </AbsoluteFill>;
}
