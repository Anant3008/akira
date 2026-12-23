import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';

const maxOutputBytes = 16 * 1024;
const captureTimeoutMs = 5_000;

export const actionNameSchema = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
export const captureKindSchema = z.enum(['http', 'terminal']);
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
const actionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('http'), url: loopbackUrl,
    ...filteredFields }),
  z.strictObject({
    kind: z.literal('terminal'),
    script: z.string().regex(/\.(?:mjs|cjs|js)$/),
    args: z.array(z.string()).default([]),
    ...filteredFields,
  }),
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
  const response = await fetch(action.url, { method: 'GET', redirect: 'manual', signal });
  const text = await readBody(response.body);
  return {
    request: { method: 'GET', path: action.url.pathname },
    status: response.status,
    body: publicOutput(text, action.publicFields),
  };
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
  const cwd = path ? dirname(resolve(path)) : process.cwd();

  return {
    list: () => Array.from(actions, ([name, action]) => ({ name, kind: action.kind })),
    async run(name: string, kind: Action['kind'], deadlineAt: number, requestSignal: AbortSignal) {
      const action = actions.get(name);
      if (!action || action.kind !== kind) throw new Error('No configured capture action matches this name and kind.');
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 0) throw new Error('Production session is timed_out.');
      const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(Math.min(captureTimeoutMs, remainingMs))]);
      signal.throwIfAborted();
      const startedAt = new Date().toISOString();
      const started = performance.now();
      const capture = action.kind === 'http' ? await captureHttp(action, signal) : await captureTerminal(action, cwd, signal);
      signal.throwIfAborted();
      const output = ('body' in capture ? capture.body : capture.stdout) ?? {};
      const identifiers: Record<string, string | number> = {};
      for (const key of action.identityFields) {
        if (!Object.hasOwn(output, key)) continue;
        const value: unknown = Reflect.get(output, key);
        if ((typeof value === 'string' && value.trim()) || typeof value === 'number') identifiers[key] = value;
      }
      return { kind, action: name, startedAt, durationMs: Math.round(performance.now() - started),
        ...capture, identifiers };
    },
  };
}
