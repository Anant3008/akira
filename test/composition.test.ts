import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { captions, composeDemo } from '../src/composition.js';
import { storyboardSchema, verifyStoryboard } from '../src/storyboard.js';
import { directionSchema } from '../src/direction.js';
import { browserShotDelay } from '../src/video-timing.js';

const storyboardId = 'fa83ea6c-1b03-4bee-9f14-c1b07121ba00';
const verificationId = 'fa83ea6c-1b03-4bee-9f14-c1b07121ba01';
const captureId = 'fa83ea6c-1b03-4bee-9f14-c1b07121ba02';
const storyboard = storyboardSchema.parse(JSON.parse(readFileSync(
  new URL('../examples/orders/storyboard.json', import.meta.url), 'utf8',
)));

test('composes a labeled partial export using only the verified scene and its evidence', () => {
  const report = verifyStoryboard(storyboard, [{ id: captureId, data: {
    kind: 'http', action: 'get-order', status: 200, body: { id: 'demo-order' }, identifiers: { id: 'demo-order' },
  } }]);
  const composition = composeDemo(storyboardId, verificationId, storyboard, report);
  expect(composition).toMatchObject({ outcome: 'partial', totalScenes: 2, scenes: [{
    id: 'http-lookup', startFrame: 0, rows: [{ artifactIds: [captureId] }, { artifactIds: [captureId] }],
  }] });
  expect(captions(composition)).toContain('00:00:00,000 --> 00:00:08,000');
  expect(captions(composition)).toContain('Partial demo. 1 of 2 scenes verified.');
  expect(captions(composition)).not.toContain('show-order');
});

test('a report without verified scenes cannot be composed', () => {
  const report = verifyStoryboard(storyboard, []);
  expect(() => composeDemo(storyboardId, verificationId, storyboard, report)).toThrow();
});

const browserPlan = storyboardSchema.parse({ title: 'Write a message', scenes: [{ id: 'chat', title: 'Send a message', durationSeconds: 20,
  checks: [{ type: 'value', kind: 'browser', action: 'send-chat', field: 'message', equals: 'Hello there' }] }] });
const browserCapture = { id: captureId, data: { kind: 'browser', action: 'send-chat', identifiers: {}, fields: { message: 'Hello there' },
  recordingMs: 7250, resultObservedMs: 6300, stepTimes: [{ kind: 'click', actionMs: 1200, readyMs: 1250 }], frameCount: 0 } };
const browserReport = verifyStoryboard(browserPlan, [browserCapture]);
const product = directionSchema.parse({});

test('fits a product shot to its recorded action and preserves its result caption cue', () => {
  const composed = composeDemo(storyboardId, verificationId, browserPlan, browserReport, undefined, [browserCapture], undefined, undefined, product);
  expect(composed.scenes[0].durationInFrames).toBe(8 * 24);
  expect(browserShotDelay(composed.scenes[0], composed.scenes[0].shots![0], 24)).toBe(152);
  expect(composed.scenes[0].heading).toBe('Send a message');
  expect(composed.scenes[0].panels![0].stepTimes![0].actionMs).toBe(1200);
  expect(composed.scenes[0].shots![0].caption).toBe('Hello there.');
});

test('validates camera keyframes, selected media layers and trims before accepting an edit', () => {
  const edit = (extra: Record<string, unknown>) => [{ sceneId: 'chat', shots: [{ durationSeconds: 20, checkIndexes: [0], motion: 'fade', mediaStartSeconds: 0, ...extra }] }];
  const compose = (extra: Record<string, unknown>) => composeDemo(storyboardId, verificationId, browserPlan, browserReport, undefined,
    [browserCapture], edit(extra) as any, undefined, product);
  expect(() => compose({ camera: [{ timeSeconds: 3, x: .5, y: .5, zoom: 1 }, { timeSeconds: 2, x: .5, y: .5, zoom: 1.3 }] })).toThrow('increasing time');
  expect(() => compose({ mediaStartSeconds: 7 })).toThrow('preserve the action');
  expect(() => compose({ layers: [{ type: 'media', artifactId: verificationId, x: 0, y: 0, width: 1, height: 1 }] })).toThrow('selected verified artifacts');
  const result = compose({ layout: 'product', mediaStartSeconds: 1, camera: [{ timeSeconds: 0, x: .5, y: .5, zoom: 1 }, { timeSeconds: 5, x: .4, y: .7, zoom: 1.4 }] });
  expect(browserShotDelay(result.scenes[0], result.scenes[0].shots![0], 24)).toBe(128);
});
