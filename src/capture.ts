import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import { browserRequestSchema } from './browser-network.js';
import { captureDocker } from './docker-capture.js';
import { observeKafka } from './kafka-capture.js';

const maxOutputBytes = 16 * 1024;
const captureTimeoutMs = 5_000;
const kafkaTimeoutMs = 12_000;

export const actionNameSchema = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
export const captureKindSchema = z.enum(['http', 'terminal', 'docker_inspect', 'docker_logs', 'docker_events', 'kafka', 'browser']);
const publicFieldsSchema = z.record(
  z.string(), z.union([z.enum(['number', 'boolean']), z.array(z.string().max(200)).min(1)]),
);
type PublicFields = z.infer<typeof publicFieldsSchema>;

const loopbackUrl = z.url().transform((value) => new URL(value)).refine((url) => (
  url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname) &&
  !url.username && !url.password && !url.search && !url.hash
));
const filteredFields = {
  publicFields: publicFieldsSchema,
  identityFields: z.array(z.string()).default([]),
};
const match = z.strictObject({ field: z.string().min(1).max(100),
  equals: z.union([z.string().max(200), z.number(), z.boolean()]) });
const container = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/);
const selector = z.string().trim().min(1).max(200);
const browserStep = z.union([
  z.strictObject({ click: selector, waitFor: selector.optional() }),
  z.strictObject({ scroll: selector, deltaY: z.number().int().min(-1200).max(1200).refine((value) => value !== 0), waitFor: selector.optional() }),
  z.strictObject({ fill: selector, text: z.string().min(1).max(200), waitFor: selector.optional() }),
]);
export type BrowserStep = z.infer<typeof browserStep>;

const actionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('http'), url: loopbackUrl, method: z.enum(['GET', 'POST']).default('GET'),
    ...filteredFields }),
  z.strictObject({ kind: z.literal('browser'), url: loopbackUrl, region: selector,
    mask: z.array(selector).max(16).default([]), fields: z.record(z.string().max(80), selector),
    steps: z.array(browserStep).max(32).default([]),
    requests: z.array(browserRequestSchema).max(16).default([]),
    cursor: z.enum(['recorded','presentation']).default('recorded'),
    ...filteredFields }),
  z.strictObject({
    kind: z.literal('terminal'),
    script: z.string().regex(/\.(?:mjs|cjs|js)$/),
    args: z.array(z.string()).default([]),
    ...filteredFields,
  }),
  z.strictObject({ kind: z.literal('docker_inspect'), container }),
  z.strictObject({ kind: z.literal('docker_logs'), container, match, ...filteredFields }),
  z.strictObject({ kind: z.literal('docker_events'), container,
    lookbackSeconds: z.number().int().min(1).max(300).default(60) }),
  z.strictObject({ kind: z.literal('kafka'), topic: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,248}$/),
    broker: z.string().regex(/^127\.0\.0\.1:[0-9]{1,5}$/).refine((value) => {
      const port = Number(value.split(':')[1]);
      return port >= 1 && port <= 65535;
    }), windowMs: z.number().int().min(250).max(8_000).default(4_000), match, ...filteredFields }),
]);

const profileSchema = z.strictObject({ actions: z.record(actionNameSchema, actionSchema) });
type Action = z.infer<typeof actionSchema>;

function publicOutput(text: string, fields: PublicFields) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const values = new Map<string, string | number | boolean>();
  for (const [key, rule] of Object.entries(fields)) {
    if (!Object.hasOwn(parsed, key)) continue;
    const value: unknown = Reflect.get(parsed, key);
    if (rule === 'boolean' && typeof value === 'boolean') values.set(key, value);
    if (rule === 'number' && typeof value === 'number' && Number.isFinite(value)) values.set(key, value);
    if (Array.isArray(rule) && typeof value === 'string' && rule.includes(value)) values.set(key, value);
  }
  return Object.fromEntries(values);
}

async function readBody(body: Response['body']) {
  if (!body) return '';
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxOutputBytes) throw new Error('HTTP response exceeds the 16 KiB capture limit.');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
}

async function captureHttp(action: Extract<Action, { kind: 'http' }>, signal: AbortSignal) {
  const response = await fetch(action.url, { method: action.method, redirect: 'manual', signal });
  const text = await readBody(response.body);
  return {
    request: { method: action.method, path: action.url.pathname },
    status: response.status,
    body: publicOutput(text, action.publicFields),
  };
}

function matchingFields(action: Extract<Action, { kind: 'kafka' | 'docker_logs' }>, text: string) {
  const fields = publicOutput(text, action.publicFields);
  return fields && Object.hasOwn(fields, action.match.field) && fields[action.match.field] === action.match.equals
    ? fields : null;
}

async function runCapture(action: Action, cwd: string, signal: AbortSignal) {
  switch (action.kind) {
    case 'http': return captureHttp(action, signal);
    case 'browser': {
      const { captureBrowser } = await import('./browser-capture.js');
      return captureBrowser(action, (text) => publicOutput(text, action.publicFields), signal);
    }
    case 'terminal': return captureTerminal(action, cwd, signal);
    case 'docker_inspect': return captureDocker(action.container, 'docker_inspect', 0, signal);
    case 'docker_events': return captureDocker(action.container, 'docker_events', action.lookbackSeconds, signal);
    case 'docker_logs': {
      const { container, logs } = await captureDocker(action.container, 'docker_logs', 0, signal);
      for (const log of (logs ?? []).reverse()) {
        const fields = matchingFields(action, log.text);
        if (fields) return { container, stream: log.stream, fields };
      }
      return { container, stream: null, fields: null };
    }
    case 'kafka': {
      const { topic, groupId, record } = await observeKafka(action.broker, action.topic, action.windowMs,
        (text) => matchingFields(action, text), signal);
      return { topic, groupId, fields: record?.value ?? null, partition: record?.partition ?? null,
        offset: record?.offset ?? null, timestamp: record?.timestamp ?? null };
    }
  }
}

function captureTerminal(action: Extract<Action, { kind: 'terminal' }>, cwd: string, signal: AbortSignal) {
  const script = resolve(cwd, action.script);
  return new Promise<{ exitCode: number; stdout: ReturnType<typeof publicOutput>; stderrPresent: boolean }>(
    (resolveResult, reject) => {
      execFile(process.execPath, [script, ...action.args], {
        cwd, env: {}, signal, killSignal: 'SIGKILL', maxBuffer: maxOutputBytes,
      }, (error, stdout, stderr) => {
        const exitCode = error ? error.code : 0;
        if (typeof exitCode !== 'number') {
          reject(new Error('The terminal action did not finish within its capture limits.'));
          return;
        }
        resolveResult({
          exitCode,
          stdout: publicOutput(stdout, action.publicFields),
          stderrPresent: stderr.length > 0,
        });
      });
    },
  );
}

export function loadCaptureProfile(path: string | undefined) {
  let actions = new Map<string, Action>();
  if (path) {
    try {
      const profile = profileSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
      actions = new Map(Object.entries(profile.actions));
    } catch {
      throw new Error('Could not read a valid capture profile from AKIRA_CAPTURE_PROFILE.');
    }
  }
  const aliases = new Set<string>();
  for (const action of actions.values()) {
    if (action.kind !== 'browser') continue;
    for (const request of action.requests) {
      if (actions.has(request.action) || aliases.has(request.action)) {
        throw new Error(`Browser HTTP alias "${request.action}" must have one owner and must not shadow a configured action.`);
      }
      aliases.add(request.action);
    }
  }
  const cwd = path ? dirname(resolve(path)) : process.cwd();

  return {
    list: () => {
      const list: {name:string;kind:Action['kind'];viaBrowser?:string}[]=Array.from(actions,([name,action])=>({name,kind:action.kind}));
      for(const [name,action] of actions) if(action.kind==='browser') for(const request of action.requests) {
        list.push({name:request.action,kind:'http',viaBrowser:name});
      }
      return list;
    },
    async run(name: string, kind: Action['kind'], deadlineAt: number, requestSignal: AbortSignal) {
      const action = actions.get(name);
      if (!action || action.kind !== kind) throw new Error('No configured capture action matches this name and kind.');
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 0) throw new Error('Production session is timed_out.');
      const limit = action.kind === 'browser' ? 90_000 : action.kind === 'kafka' ? kafkaTimeoutMs : captureTimeoutMs;
      const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(Math.min(limit, remainingMs))]);
      signal.throwIfAborted();
      const startedAt = new Date().toISOString();
      const started = performance.now();
      const capture = await runCapture(action, cwd, signal);
      signal.throwIfAborted();
      const output = ('body' in capture ? capture.body : 'stdout' in capture ? capture.stdout : capture.fields) ?? {};
      const identityFields = 'identityFields' in action ? action.identityFields : [];
      const identifiers: Record<string, string | number> = {};
      for (const key of identityFields) {
        if (!Object.hasOwn(output, key)) continue;
        const value: unknown = Reflect.get(output, key);
        if ((typeof value === 'string' && value.trim()) || typeof value === 'number') identifiers[key] = value;
      }
      const { recording, ...evidence } = 'recording' in capture ? capture : { ...capture, recording: undefined };
      return {
        recording,
        data: { kind, action: name, startedAt, durationMs: Math.round(performance.now() - started), ...evidence, identifiers },
      };
    },
  };
}
