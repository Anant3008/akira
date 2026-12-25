import type { DemoComposition } from './composition.js';

export function browserShotDelay(scene: DemoComposition['scenes'][number], shot: NonNullable<DemoComposition['scenes'][number]['shots']>[number], fps: number): number {
  const recordingMs = Math.max(0, ...(scene.panels ?? []).filter((panel) => panel.source === 'browser' && shot.artifactIds.includes(panel.id) &&
    (!shot.stage || shot.stage.entities.some(entity => entity.type === 'browser' && entity.artifactId === panel.id && entity.frozenAtMs === undefined) ||
      shot.layers?.some(layer => layer.type === 'media' && layer.artifactId === panel.id)))
    .map((panel) => panel.resultObservedMs ?? panel.recordingMs ?? 0));
  return Math.min(shot.durationInFrames, Math.max(0, Math.ceil((recordingMs / 1000 - (shot.mediaStartSeconds ?? 0)) * fps)));
}
