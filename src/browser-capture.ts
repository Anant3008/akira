import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { maxBrowserVideoBytes, maxBrowserVideoMs } from './media.js';
import { capturedThemeSchema } from './automatic-direction.js';
import { createBrowserPerformer } from './browser-performance.js';
import type { z } from 'zod';
import type { browserRequestSchema, browserExchangeSchema, cursorSampleSchema } from './browser-network.js';
import type { BrowserStep } from './capture.js';

const viewport = { width: 1152, height: 648 };
const execute = promisify(execFile);
const actionLeadInMs = 650;
const actionReadMs = 720;

function cropRegion(bounds: { x: number; y: number; width: number; height: number } | null) {
  if (!bounds || bounds.x < 0 || bounds.y < 0 || bounds.x + bounds.width > viewport.width ||
      bounds.y + bounds.height > viewport.height) throw new Error('The approved browser region must fit inside the viewport.');
  const x = Math.ceil(bounds.x / 2) * 2;
  const y = Math.ceil(bounds.y / 2) * 2;
  const width = Math.floor((bounds.x + bounds.width - x) / 2) * 2;
  const height = Math.floor((bounds.y + bounds.height - y) / 2) * 2;
  if (width < 2 || height < 2) throw new Error('The approved browser region is too small to record.');
  return `crop=${width}:${height}:${x}:${y}`;
}

export async function captureBrowser(action: {
  url: URL; region: string; mask: string[]; fields: Record<string, string>;
  steps: BrowserStep[]; requests?: z.infer<typeof browserRequestSchema>[]; cursor?: 'recorded'|'presentation'; identityFields?: string[];
}, selectFields: (text: string) => Record<string, string | number | boolean> | null, signal: AbortSignal) {
  const { chromium } = await import('playwright');
  signal.throwIfAborted();
  const scratch = await mkdtemp(join(tmpdir(), 'akira-browser-'));
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  const close = () => { void browser?.close().catch(() => {}); };
  try {
    browser = await chromium.launch({ executablePath: process.env.AKIRA_CHROME_PATH, timeout: 5_000 });
    signal.addEventListener('abort', close, { once: true });
    signal.throwIfAborted();
    let recordingStart = 0;
    const httpExchanges: z.infer<typeof browserExchangeSchema>[] = [];
    const cursorPath: z.infer<typeof cursorSampleSchema>[] = [];
    const context = await browser.newContext({ viewport, acceptDownloads: false, serviceWorkers: 'block' });
    context.setDefaultTimeout(4_000);
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const approved = action.requests?.find(rule => rule.method === request.method() && rule.path === url.pathname && !url.search);
      if ((request.method() !== 'GET' && !approved) || url.origin !== action.url.origin || url.username || url.password) {
        return route.abort();
      }
      try {
        const startedMs = recordingStart ? Math.max(0, Math.round(performance.now()-recordingStart)) : 0;
        const response = await route.fetch({ maxRedirects: 0, timeout: 4_000 });
        try {
          if (response.status() >= 300 && response.status() < 400) return await route.abort();
          if (approved && recordingStart && httpExchanges.length < 32) {
            const bytes = await response.body();
            const body = bytes.length <= 16*1024 ? selectFields(bytes.toString('utf8')) : null;
            const identifiers: Record<string,string|number> = {};
            for (const key of action.identityFields ?? []) {
              const value = body?.[key];
              if (typeof value === 'string' || typeof value === 'number') identifiers[key] = value;
            }
            httpExchanges.push({...approved, startedMs, completedMs: Math.max(startedMs,Math.round(performance.now()-recordingStart)), status: response.status(),body,identifiers});
          }
          await route.fulfill({ response });
        } finally {
          await response.dispose();
        }
      } catch {
        await route.abort().catch(() => {});
      }
    });
    const page = await context.newPage();
    const response = await page.goto(action.url.href, { waitUntil: 'domcontentloaded' });
    if (!response?.ok()) throw new Error('The browser capture page did not return a successful response.');
    const region = page.locator(action.region);
    if (action.mask.length) await page.addStyleTag({
      content: `:is(${action.region}) :is(${action.mask.join(',')}) { opacity: 0 !important; }`,
    });
    await region.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const visualTheme = capturedThemeSchema.parse(await region.evaluate(root => {
      const css = (element: Element) => getComputedStyle(element);
      const hex = (value: string, fallback: string) => {
        const channels = value.match(/[\d.]+/g)?.map(Number);
        if (!channels || channels.length < 3 || (channels.length > 3 && channels[3] < 1)) return fallback;
        return '#'+channels.slice(0,3).map(n=>Math.round(n).toString(16).padStart(2,'0')).join('');
      };
      const style = css(root), body = css(document.body);
      const background = hex(body.backgroundColor,'#ffffff');
      const surface = hex(style.backgroundColor,background);
      const ink = hex(style.color,'#173e36');
      const control = root.querySelector('button, [role="button"], input[type="submit"]');
      const heading = root.querySelector('h1, h2');
      const font = (value: string) => value.slice(0,150);
      return {background,surface,foreground:ink,muted:ink,
        accent:control ? hex(css(control).backgroundColor,ink) : ink,
        fontFamily:font(style.fontFamily),displayFamily:font(heading ? css(heading).fontFamily : style.fontFamily)};
    }));
    const crop = cropRegion(await region.boundingBox());
    const documentTime = await page.evaluate(() => performance.timeOrigin);
    const checkRegion = async () => {
      if (new URL(page.url()).origin !== action.url.origin || await page.evaluate(() => performance.timeOrigin) !== documentTime ||
          cropRegion(await region.boundingBox()) !== crop) {
        throw new Error('Browser recording requires the same page document and fixed capture region.');
      }
      for (const mask of action.mask) {
        if (!await region.locator(mask).evaluateAll((nodes) => nodes.every((node) => getComputedStyle(node).opacity === '0'))) {
          throw new Error('A configured browser recording mask did not apply.');
        }
      }
    };
    await checkRegion();
    const raw = join(scratch, 'recording.webm');
    const output = join(scratch, 'approved-region.webm');
    const bounds = await region.boundingBox();
    if (!bounds) throw new Error('The capture region is missing.');
    const performer = await createBrowserPerformer(page, bounds, signal, { visible: action.cursor !== 'presentation', onCursor: point => {
      if (recordingStart && cursorPath.length < 4096) cursorPath.push({...point,timeMs:Math.max(0,Math.round(performance.now()-recordingStart))});
    }});
    const readFields = async (timeout?: number) => selectFields(JSON.stringify(Object.fromEntries(await Promise.all(Object.entries(action.fields).map(async ([name, selector]) => (
      [name, (await region.locator(selector).innerText({ timeout })).trim()]
    ))))));
    await page.screencast.start({ path: raw, size: viewport, fps: 24 });
    recordingStart = performance.now();
    const recordingStartedAt = new Date().toISOString();
    cursorPath.push({...performer.position(),timeMs:0,action:'move'});
    const stepTimes: { kind: 'click' | 'fill' | 'scroll'; actionMs: number; readyMs: number; clickMs?: number; startMs: number; x: number; y: number }[] = [];
    let earlyFields: Awaited<ReturnType<typeof readFields>> = null;
    let resultObservedMs = 0;
    await setTimeout(actionLeadInMs, undefined, { signal });
    for (const [index, step] of action.steps.entries()) {
      const startMs = Math.round(performance.now() - recordingStart);
      const locator = region.locator('click' in step ? step.click : 'fill' in step ? step.fill : step.scroll);
      if ('fill' in step && await locator.getAttribute('type') === 'password') {
        throw new Error('Browser capture cannot fill password fields.');
      }
      const { normalized, clickPosition } = await performer.approach(locator);
      if ('click' in step) await performer.press(locator, clickPosition);
      else if ('fill' in step) await performer.type(locator, step.text, clickPosition);
      else await performer.scroll(step.deltaY);
      const actionMs = Math.round(performance.now() - recordingStart);
      const kind = 'click' in step ? 'click' : 'fill' in step ? 'fill' : 'scroll';
      if (step.waitFor) await region.locator(step.waitFor).waitFor({ state: 'visible' });
      await checkRegion();
      stepTimes.push({ kind, startMs, ...normalized, actionMs, readyMs: Math.round(performance.now() - recordingStart), ...(kind === 'click' && { clickMs: actionMs }) });
      if (index === action.steps.length - 1) {
        try {
          earlyFields = await readFields(250);
          resultObservedMs = Math.ceil(performance.now() - recordingStart);
        } catch { signal.throwIfAborted(); }
      }
      await setTimeout(actionReadMs, undefined, { signal });
    }
    const fields = await readFields();
    await checkRegion();
    if (!earlyFields || JSON.stringify(earlyFields) !== JSON.stringify(fields)) resultObservedMs = Math.ceil(performance.now() - recordingStart);
    cursorPath.push({...performer.position(),timeMs:Math.round(performance.now()-recordingStart),action:'move'});
    await page.screencast.stop();
    signal.throwIfAborted();
    await execute('ffmpeg', ['-nostdin', '-v', 'error', '-i', raw, '-vf', crop, '-an', '-c:v', 'libvpx-vp9',
      '-threads', '2', '-deadline', 'realtime', '-cpu-used', '5', '-crf', '24', '-b:v', '0', output], { signal });
    const { stdout } = await execute('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1', output], { signal });
    const recordingMs = Math.round(Number(stdout) * 1000);
    if (!Number.isFinite(recordingMs) || recordingMs <= 0 || recordingMs > maxBrowserVideoMs ||
        (await stat(output)).size > maxBrowserVideoBytes) throw new Error('The browser recording exceeds its capture limits.');
    return { path: new URL(page.url()).pathname, fields, recordingMs, stepTimes, resultObservedMs: Math.min(recordingMs, resultObservedMs),
      visualTheme, recordingStartedAt, httpExchanges, cursorMode: action.cursor ?? 'recorded', cursorPath,
      captureStyle: 'natural', viewport: { width: bounds.width, height: bounds.height }, recording: await readFile(output, { signal }) };
  } finally {
    signal.removeEventListener('abort', close);
    try {
      await browser?.close();
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
}
