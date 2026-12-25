import { backendCaptionFrame } from './backend-timeline.js';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { makeCancelSignal, renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { captions, compositionSchema, verificationEvidenceIds, type DemoComposition } from './composition.js';
import { explorationArtifactSchema } from './exploration.js';
import { browserFrameName, browserVideoName } from './media.js';
import type { SessionStore } from './session-store.js';
import { browserShotDelay } from './video-timing.js';

export const exportFiles = ['demo.mp4', 'storyboard.json', 'evidence.json', 'composition.json', 'captions.srt'];
const maxRenderMs = 240_000;
const entryPoint = fileURLToPath(new URL('./video.js', import.meta.url));
const rootDir = fileURLToPath(new URL('..', import.meta.url));

function collectMedia(composition: DemoComposition) {
  const mediaFiles = new Map<string, { id: string; index?: number; audio?: boolean }>();
  for (const scene of composition.scenes) {
    for (const panel of scene.panels ?? []) {
      if (panel.source !== 'browser') continue;
      if (panel.recordingMs) mediaFiles.set(browserVideoName(panel.id), { id: panel.id });
      else for (let index = 0; index < panel.frameCount; index++) {
        mediaFiles.set(browserFrameName(panel.id, index), { id: panel.id, index });
      }
    }
  }
  if (composition.direction?.audio) {
    const id = composition.direction.audio.artifactId;
    mediaFiles.set(`${id}-audio.wav`, { id, audio: true });
  }
  for (const effect of composition.direction?.effects ?? []) mediaFiles.set(`${effect.artifactId}-audio.wav`, { id: effect.artifactId, audio: true });
  return mediaFiles;
}

async function stageMedia(store: SessionStore, sessionId: string, media: string, mediaFiles: ReturnType<typeof collectMedia>) {
  if (!mediaFiles.size) return;
  await mkdir(media, { mode: 0o700 });
  for (const [name, { id, index, audio }] of mediaFiles) {
    const bytes = audio ? store.readAudio(sessionId, id) : index === undefined ? store.readCaptureVideo(sessionId, id) : store.readCaptureImage(sessionId, id, index);
    await writeFile(join(media, name), bytes);
  }
}

export async function previewDemo(store: SessionStore, sessionId: string, compositionId: string, requested: number[] | undefined, requestSignal: AbortSignal) {
  const session = store.get(sessionId);
  const artifact = store.readArtifact(sessionId, compositionId);
  if (session.status !== 'active' || session.phase !== 'EDITING' || artifact.source !== 'composition' ||
      artifact.data.storyboardId !== session.storyboardId || artifact.data.verificationId !== session.verificationId) {
    throw new Error('Preview requires the current verified composition during EDITING.');
  }
  const composition = compositionSchema.parse(artifact.data);
  const candidates = new Set<number>();
  const warnings: string[] = [];
  if (composition.opening) candidates.add(Math.floor(composition.opening.durationInFrames / 2));
  if (composition.overview) candidates.add((composition.opening?.durationInFrames ?? 0) + Math.floor(composition.overview.durationInFrames / 2));
  for (const scene of composition.scenes) {
    let start = scene.startFrame;
    for (const shot of scene.shots ?? [{ durationInFrames: scene.durationInFrames }]) {
      candidates.add(start + Math.floor(shot.durationInFrames / 2));
      if ('artifactIds' in shot) {
        if(shot.cursor?.mode==='guided') for(const key of shot.cursor.keyframes) candidates.add(start+Math.min(shot.durationInFrames-1,Math.round(key.timeSeconds*composition.fps)));
        if (shot.stage) {
          const seconds = [0, shot.stage.transitionSeconds / 2, shot.stage.transitionSeconds,
            ...shot.stage.entities.flatMap(entity => entity.keyframes?.map(key => key.timeSeconds) ?? []),
            ...(shot.camera?.map(key => key.timeSeconds) ?? [])];
          for (const time of seconds) candidates.add(start + Math.min(shot.durationInFrames - 1, Math.max(0, Math.round(time * composition.fps))));
        }
        if (shot.motion !== 'cut') candidates.add(start + Math.min(shot.durationInFrames - 1, Math.round(composition.fps * 0.18)));
        for (const panel of (scene.panels ?? []).filter(panel => panel.source === 'browser' && shot.artifactIds.includes(panel.id))) {
          if (panel.recordingMs) {
            const playbackFrames = Math.max(0, panel.recordingMs / 1000 - (shot.mediaStartSeconds ?? 0)) * composition.fps;
            if (shot.durationInFrames - playbackFrames > composition.fps * 1.5) warnings.push(`${scene.id}: browser recording freezes for more than 1.5 seconds. Shorten this shot.`);
            if (shot.browserPhase!=='action' && shot.durationInFrames < (panel.resultObservedMs ?? panel.recordingMs) * composition.fps / 1000 - (shot.mediaStartSeconds ?? 0) * composition.fps) warnings.push(`${scene.id}: the shot ends before its verified browser result.`);
          }
        }
        const delay = Math.min(shot.durationInFrames, Math.max(browserShotDelay(scene, shot, composition.fps), composition.backend && (composition.direction?.style === 'system' || shot.layout === 'system') ? backendCaptionFrame(composition.backend, scene, shot) - start : 0));
        if (delay && shot.browserPhase!=='action') {
          candidates.add(start + Math.floor(delay / 2));
          candidates.add(start + Math.min(shot.durationInFrames - 1, delay + composition.fps));
          if (shot.durationInFrames - delay < composition.fps) warnings.push(`${scene.id}: less than one second remains for the browser result caption.`);
        }
        if (shot.browserPhase!=='action' && (shot.durationInFrames - delay) / composition.fps < Math.max(1, shot.caption.split(/\s+/).length * 0.3)) {
          warnings.push(`${scene.id}: caption may be too short to read.`);
        }
      }
      start += shot.durationInFrames;
    }
  }
  if (composition.closing) candidates.add(composition.durationInFrames - Math.ceil(composition.closing.durationInFrames / 2));
  for (const event of composition.backend?.events ?? []) {
    for (const delta of [-1, 1, Math.round(composition.fps * .6)]) {
      const frame = event.frame + delta;
      if (frame >= 0 && frame < composition.durationInFrames) candidates.add(frame);
    }
  }
  for (const link of composition.backend?.links ?? []) candidates.add(Math.min(composition.durationInFrames - 1, link.frame + Math.round(composition.fps * .4)));
  const candidateFrames = [...candidates].sort((a, b) => a - b);
  const frames = requested ?? (candidateFrames.length <= 8 ? candidateFrames : Array.from({ length: 8 }, (_, i) => candidateFrames[Math.round(i * (candidateFrames.length - 1) / 7)]));
  if (!frames.length || frames.some((frame) => !Number.isInteger(frame) || frame < 0 || frame >= composition.durationInFrames)) throw new Error('Preview frames must be within the composition.');
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(Math.min(maxRenderMs, Math.max(1, session.deadlineAt - Date.now())))]);
  const { cancel, cancelSignal } = makeCancelSignal();
  const workspace = await mkdtemp(join(tmpdir(), 'akira-preview-'));
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    const media = join(workspace, 'media');
    const mediaFiles = collectMedia(composition);
    await stageMedia(store, sessionId, media, mediaFiles);
    const serveUrl = await bundle({ entryPoint, rootDir, outDir: join(workspace, 'bundle'), enableCaching: false,
      ...(mediaFiles.size && { publicDir: media }), onProgress: () => {}, onPublicDirCopyProgress: () => {} });
    const inputProps = { composition };
    const browserExecutable = process.env.AKIRA_CHROME_PATH;
    const config = await selectComposition({ serveUrl, id: 'AkiraDemo', inputProps, browserExecutable, cancelSignal, logLevel: 'error' });
    const images = [];
    for (const frame of frames) {
      signal.throwIfAborted();
      const still = await renderStill({ serveUrl, composition: config, inputProps, frame, imageFormat: 'jpeg', scale: 0.65,
        jpegQuality: 75, browserExecutable, cancelSignal, logLevel: 'error' });
      if (!still.buffer) throw new Error('Preview did not produce an image.');
      images.push({ frame, data: still.buffer.toString('base64') });
    }
    return { frames, candidateFrames, warnings, images };
  } finally {
    signal.removeEventListener('abort', cancel);
    await rm(workspace, { recursive: true, force: true });
  }
}

export async function renderDemo(store: SessionStore, sessionId: string, compositionId: string, requestSignal: AbortSignal) {
  const { data } = store.readArtifact(sessionId, compositionId);
  const composition = compositionSchema.parse(data);
  const mediaFiles = collectMedia(composition);
  const files = [...exportFiles, ...Array.from(mediaFiles.keys(), (name) => `media/${name}`)];
  requestSignal.throwIfAborted();
  const session = store.beginRender(sessionId, compositionId);
  const destination = store.exportPath(sessionId, compositionId);
  if (files.every((file) => existsSync(join(destination, file)))) {
    return { directory: store.finishRender(sessionId, compositionId), files };
  }
  if (session.status === 'completed' || existsSync(destination)) throw new Error('The completed export is missing files.');

  const storyboard = store.readArtifact(sessionId, composition.storyboardId);
  const verification = store.readArtifact(sessionId, composition.verificationId);
  const captures = verificationEvidenceIds(verification.data).map((id) => store.readArtifact(sessionId, id));
  const exploration = composition.explorationId ? store.readArtifact(sessionId, composition.explorationId) : undefined;
  const repository = exploration
    ? store.readArtifact(sessionId, explorationArtifactSchema.parse(exploration.data).repositoryId) : undefined;
  const remainingMs = session.deadlineAt - Date.now();
  if (remainingMs <= 0) throw new Error('Production session is timed_out.');
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(Math.min(maxRenderMs, remainingMs))]);
  const { cancel, cancelSignal } = makeCancelSignal();
  const owner = store.claimRender(sessionId, compositionId);
  const heartbeat = setInterval(() => {
    try { store.renewRender(sessionId, owner); } catch { cancel(); }
  }, 5_000);
  let workspace: string | undefined;
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    const ready = store.readyRenderPath(sessionId, compositionId);
    if (existsSync(ready)) {
      if (!files.every(file => existsSync(join(ready, file)))) throw new Error('The render checkpoint is missing files.');
      return { directory: store.finishRender(sessionId, compositionId, ready, owner), files };
    }
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
    workspace = await mkdtemp(join(dirname(destination), '.render-'));
    const staging = join(workspace, 'export');
    await mkdir(staging, { mode: 0o700 });
    const media = join(staging, 'media');
    await stageMedia(store, sessionId, media, mediaFiles);
    const json = (name: string, value: unknown) => writeFile(join(staging, name), JSON.stringify(value, null, 2) + '\n');
    await Promise.all([
      json('storyboard.json', storyboard.data),
      json('evidence.json', { verification, captures, ...(exploration && { staticArchitecture: { exploration, repository } }) }),
      json('composition.json', composition),
      writeFile(join(staging, 'captions.srt'), captions(composition)),
    ]);
    const serveUrl = await bundle({ entryPoint, rootDir, outDir: join(workspace, 'bundle'), enableCaching: false,
      ...(mediaFiles.size && { publicDir: media }),
      onProgress: () => {}, onPublicDirCopyProgress: () => {} });
    signal.throwIfAborted();
    const inputProps = { composition };
    const browserExecutable = process.env.AKIRA_CHROME_PATH;
    const config = await selectComposition({ serveUrl, id: 'AkiraDemo', inputProps, browserExecutable,
      cancelSignal, logLevel: 'error' });
    await renderMedia({ serveUrl, composition: config, inputProps, cancelSignal, browserExecutable,
      outputLocation: join(staging, 'demo.mp4'), codec: 'h264', muted: !composition.direction?.audio && !composition.direction?.effects?.length, logLevel: 'error', concurrency: 2 });
    signal.throwIfAborted();
    const checkpoint = store.checkpointRender(sessionId, compositionId, owner, staging);
    return { directory: store.finishRender(sessionId, compositionId, checkpoint, owner), files };
  } finally {
    clearInterval(heartbeat);
    store.releaseRender(sessionId, owner);
    signal.removeEventListener('abort', cancel);
    if (workspace) await rm(workspace, { recursive: true, force: true });
  }
}
