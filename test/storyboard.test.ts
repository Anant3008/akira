import { expect, test } from 'vitest';
import { storyboardSchema, verifyStoryboard } from '../src/storyboard.js';

test('matching capture times cannot stand in for an approved identifier', () => {
  const storyboard = storyboardSchema.parse({ title: 'Check the order', scenes: [{
    id: 'order-link', title: 'The captures show the same order', durationSeconds: 1, checks: [{
      type: 'shared_identifier',
      left: { kind: 'http', action: 'get-order', field: 'id' },
      right: { kind: 'terminal', action: 'show-order', field: 'id' },
    }],
  }] });
  const recordedAt = '2026-12-23T15:00:00.000Z';
  const report = verifyStoryboard(storyboard, [
    { id: 'http-capture', data: { kind: 'http', action: 'get-order', startedAt: recordedAt, identifiers: {} } },
    { id: 'terminal-capture', data: { kind: 'terminal', action: 'show-order', startedAt: recordedAt, identifiers: {} } },
  ]);

  expect(report).toMatchObject({ outcome: 'blocked', scenes: [{ checks: [{
    passed: false, observed: [null, null], artifactIds: ['http-capture', 'terminal-capture'],
  }] }] });
});
