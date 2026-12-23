import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { captions, composeDemo } from '../src/composition.js';
import { storyboardSchema, verifyStoryboard } from '../src/storyboard.js';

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
