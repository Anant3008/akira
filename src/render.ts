import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { makeCancelSignal, renderMedia, selectComposition } from '@remotion/renderer';
import { captions, compositionSchema, verificationEvidenceIds } from './composition.js';
import { explorationArtifactSchema } from './exploration.js';
import { browserFrameName, browserVideoName } from './media.js';
import type { SessionStore } from './session-store.js';

export const exportFiles = ['demo.mp4', 'storyboard.json', 'evidence.json', 'composition.json', 'captions.srt'];
const maxRenderMs = 240_000;
const entryPoint = fileURLToPath(new URL('./video.js', import.meta.url));
const rootDir = fileURLToPath(new URL('..', import.meta.url));

export async function renderDemo(store: SessionStore, sessionId: string, compositionId: string, requestSignal: AbortSignal) {
  const { data } = store.readArtifact(sessionId, compositionId);
  const composition = compositionSchema.parse(data);
  const mediaFiles = new Map<string, { id: string; index?: number }>();
  for (const scene of composition.scenes) {
    for (const panel of scene.panels ?? []) {
      if (panel.source !== 'browser') continue;
      if (panel.recordingMs) mediaFiles.set(browserVideoName(panel.id), { id: panel.id });
      else for (let index = 0; index < panel.frameCount; index++) {
        mediaFiles.set(browserFrameName(panel.id, index), { id: panel.id, index });
      }
    }
  }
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
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
  const workspace = await mkdtemp(join(dirname(destination), '.render-'));
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    const staging = join(workspace, 'export');
    await mkdir(staging, { mode: 0o700 });
    const media = join(staging, 'media');
    if (mediaFiles.size) {
      await mkdir(media, { mode: 0o700 });
      for (const [name, { id, index }] of mediaFiles) {
        const bytes = index === undefined ? store.readCaptureVideo(sessionId, id) : store.readCaptureImage(sessionId, id, index);
        await writeFile(join(media, name), bytes);
      }
    }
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
      outputLocation: join(staging, 'demo.mp4'), codec: 'h264', muted: true, logLevel: 'error', concurrency: 2 });
    signal.throwIfAborted();
    return { directory: store.finishRender(sessionId, compositionId, staging), files };
  } finally {
    signal.removeEventListener('abort', cancel);
    await rm(workspace, { recursive: true, force: true });
  }
}
