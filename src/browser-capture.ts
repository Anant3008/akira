import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { maxBrowserVideoBytes, maxBrowserVideoMs } from './media.js';
import { createBrowserPerformer } from './browser-performance.js';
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
  steps: BrowserStep[];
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
    const context = await browser.newContext({ viewport, acceptDownloads: false, serviceWorkers: 'block' });
    context.setDefaultTimeout(4_000);
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() !== 'GET' || url.origin !== action.url.origin || url.username || url.password) {
        return route.abort();
      }
      try {
        const response = await route.fetch({ maxRedirects: 0, timeout: 4_000 });
        try {
          if (response.status() >= 300 && response.status() < 400) return await route.abort();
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
    const performer = await createBrowserPerformer(page, bounds, signal);
    const readFields = async (timeout?: number) => selectFields(JSON.stringify(Object.fromEntries(await Promise.all(Object.entries(action.fields).map(async ([name, selector]) => (
      [name, (await region.locator(selector).innerText({ timeout })).trim()]
    ))))));
    await page.screencast.start({ path: raw, size: viewport, fps: 24 });
    const recordingStart = performance.now();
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
