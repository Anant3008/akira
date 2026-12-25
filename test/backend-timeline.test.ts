import { expect, test } from 'vitest';
import { composeDemo } from '../src/composition.js';
import { buildBackendTimeline, backendCaptionFrame } from '../src/backend-timeline.js';
import { directionSchema } from '../src/direction.js';
import { storyboardSchema, verifyStoryboard } from '../src/storyboard.js';

const uuid = (n: number) => `fa83ea6c-1b03-4bee-9f14-c1b07121ba${String(n).padStart(2, '0')}`;
const orderId = 'demo-correlated-order';
const captures = [
  { id: uuid(2), data: { kind: 'http', action: 'submit', startedAt: '2026-12-24T12:00:00.000Z', durationMs: 51,
    request: { method: 'POST', path: '/orders/demo-correlated-order' }, status: 202, body: { orderId }, identifiers: { orderId } } },
  { id: uuid(3), data: { kind: 'kafka', action: 'observe', startedAt: '2026-12-24T12:00:04.000Z', durationMs: 600,
    topic: 'orders', partition: 2, offset: '41', timestamp: String(Date.parse('2026-12-24T12:00:00.030Z')),
    fields: { orderId, event: 'OrderCreated' }, identifiers: { orderId } } },
  { id: uuid(4), data: { kind: 'docker_inspect', action: 'inspect', container: 'worker', fields: { state: 'running', running: true }, identifiers: {} } },
  { id: uuid(5), data: { kind: 'docker_logs', action: 'logs', container: 'worker', fields: { orderId, status: 'processed' }, identifiers: { orderId } } },
];
const plan = storyboardSchema.parse({ title: 'Correlated backend', scenes: [
  { id: 'api', title: 'Order accepted', durationSeconds: 5, checks: [{ type: 'value', kind: 'http', action: 'submit', equals: 202 }] },
  { id: 'event', title: 'Matching event', durationSeconds: 6, checks: [
    { type: 'value', kind: 'kafka', action: 'observe', field: 'event', equals: 'OrderCreated' },
    { type: 'shared_identifier', left: { kind: 'http', action: 'submit', field: 'orderId' }, right: { kind: 'kafka', action: 'observe', field: 'orderId' } },
  ] },
  { id: 'worker', title: 'Worker result', durationSeconds: 7, checks: [
    { type: 'value', kind: 'docker_inspect', action: 'inspect', field: 'running', equals: true },
    { type: 'value', kind: 'docker_logs', action: 'logs', field: 'status', equals: 'processed' },
    { type: 'shared_identifier', left: { kind: 'kafka', action: 'observe', field: 'orderId' }, right: { kind: 'docker_logs', action: 'logs', field: 'orderId' } },
  ] },
] });
const report = verifyStoryboard(plan, captures);
const direction = directionSchema.parse({ style: 'system' });
const compose = (selected = captures) => composeDemo(uuid(0), uuid(1), plan, verifyStoryboard(plan, selected), undefined, selected, undefined, undefined, direction);

test('builds each captured operation once and keeps source time separate from replay time', () => {
  const composition = compose();
  const backend = composition.backend!;
  expect(backend.nodes).toHaveLength(3);
  expect(backend.events.filter(e => e.artifactId === uuid(2)).map(e => e.type)).toEqual(['request','response']);
  const record = backend.events.find(e => e.type === 'record')!;
  expect(record.sourceTime).toBe('2026-12-24T12:00:00.030Z');
  expect(record.observedAt).toBe('2026-12-24T12:00:04.000Z');
  expect(record.frame).toBeGreaterThanOrEqual(5 * 24);
  expect(backend.observations.find(o => o.artifactId === uuid(3))?.data).toMatchObject({ partition: 2, offset: '41' });
  expect(backend.events.some(e => e.type === 'lifecycle')).toBe(false);
  expect(backend.timing).toBe('editorial');
  expect(backendCaptionFrame(backend, composition.scenes[0], composition.scenes[0].shots![0])).toBe(backend.events.find(e => e.type === 'response')!.frame);
});

test('links only verified identifiers and rejects a fabricated correlation', () => {
  const composition = compose();
  expect(composition.backend!.links.map(link => link.value)).toEqual([orderId, orderId]);
  const changed = captures.map(c => c.id === uuid(3) ? { ...c, data: { ...c.data, identifiers: { orderId: 'different-order' } } } : c);
  expect(() => buildBackendTimeline(composition, plan, changed)).toThrow('captured identifiers');
  expect(compose(changed).backend!.links).toHaveLength(0);
});

test('retains only supported scenes and services in a partial replay', () => {
  const composition = compose([captures[0]]);
  expect(composition.outcome).toBe('partial');
  expect(composition.backend!.nodes.map(n => n.source)).toEqual(['http']);
  expect(composition.backend!.links).toEqual([]);
  expect(composition.backend!.observations).toHaveLength(1);
});

test('service labels cannot combine source types or assign an action twice', () => {
  const composition = compose();
  expect(() => buildBackendTimeline(composition, plan, captures, { services: [{ id: 'mixed', label: 'Mixed', actions: ['submit','observe'] }] })).toThrow('source types');
  expect(() => buildBackendTimeline(composition, plan, captures, { services: [
    { id: 'one', label: 'One', actions: ['submit'] }, { id: 'two', label: 'Two', actions: ['submit'] },
  ] })).toThrow('only one service');
});

test('preserves lifecycle source chronology without using it as request latency', () => {
  const lifecycle = { id: uuid(6), data: { kind: 'docker_events', action: 'lifecycle', container: 'worker',
    startedAt: '2026-12-24T12:10:00.000Z', fields: { lastAction: 'start' }, identifiers: {},
    events: [{ action: 'start', timestampSeconds: 20 }, { action: 'create', timestampSeconds: 10 }] } };
  const lifecyclePlan = storyboardSchema.parse({ title: 'Lifecycle', scenes: [{ id: 'lifecycle', title: 'Observed lifecycle', durationSeconds: 4,
    checks: [{ type: 'value', kind: 'docker_events', action: 'lifecycle', field: 'lastAction', equals: 'start' }] }] });
  const composition = composeDemo(uuid(0), uuid(1), lifecyclePlan, verifyStoryboard(lifecyclePlan, [lifecycle]), undefined, [lifecycle], undefined, undefined, direction);
  expect(composition.backend!.events.map(e => e.lifecycleAction)).toEqual(['create','start']);
  expect(composition.backend!.events.map(e => e.lifecycleIndex)).toEqual([0,1]);
  expect(backendCaptionFrame(composition.backend!, composition.scenes[0], composition.scenes[0].shots![0])).toBe(composition.backend!.events.at(-1)!.frame);
  expect(composition.backend!.events[0].sourceTime).toBe('1970-01-01T00:00:10.000Z');
  expect(composition.backend!.events[0].observedAt).toBe('2026-12-24T12:10:00.000Z');
});
