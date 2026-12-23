import { readFileSync } from 'node:fs';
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

test('links HTTP, Kafka, and Docker logs by the observed order identifier', () => {
  const storyboard = storyboardSchema.parse(JSON.parse(readFileSync(
    new URL('../examples/distributed-orders/storyboard.json', import.meta.url), 'utf8',
  )));
  const orderId = 'demo-run-001';
  const identifiers = { orderId };
  const captures = [
    { id: 'api', data: { kind: 'http', action: 'submit-order', status: 202, identifiers } },
    { id: 'event', data: { kind: 'kafka', action: 'observe-order-event', fields: { event: 'OrderCreated' }, identifiers } },
    { id: 'state', data: { kind: 'docker_inspect', action: 'inspect-worker', fields: { running: true }, identifiers: {} } },
    { id: 'worker', data: { kind: 'docker_logs', action: 'observe-worker-log', fields: { status: 'processed' }, identifiers } },
    { id: 'lifecycle', data: { kind: 'docker_events', action: 'observe-worker-events', fields: { lastAction: 'start' }, identifiers: {} } },
  ];
  expect(verifyStoryboard(storyboard, captures)).toMatchObject({ outcome: 'complete', scenes: [
    { id: 'api-order', verified: true },
    { id: 'kafka-handoff', verified: true, checks: [{}, { artifactIds: ['api', 'event'], observed: [orderId, orderId] }] },
    { id: 'worker-result', verified: true, checks: [{}, {}, { artifactIds: ['event', 'worker'], observed: [orderId, orderId] }] },
    { id: 'worker-lifecycle', verified: true },
  ] });
  const unrelatedLog = { id: 'worker', data: { kind: 'docker_logs', action: 'observe-worker-log',
    fields: { status: 'processed' }, identifiers: { orderId: 'different-order' } } };
  expect(verifyStoryboard(storyboard, captures.map((capture) => capture.id === 'worker' ? unrelatedLog : capture)))
    .toMatchObject({ outcome: 'partial', scenes: [{}, {}, { id: 'worker-result', verified: false }, {}] });
});
