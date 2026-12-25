import type { Locator, Page } from 'playwright';
import { setTimeout } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';

export type CaptureBounds = { x: number; y: number; width: number; height: number };

// Bake the pointer into the recording or emit telemetry for the shared presentation cursor.
export async function createBrowserPerformer(page: Page, bounds: CaptureBounds, signal: AbortSignal, options: { visible?: boolean; onCursor?: (point:{x:number;y:number;action:'move'|'click'})=>void } = {}) {
  const id = `akira-pointer-${randomUUID()}`;
  let position = { x: bounds.x + bounds.width * 0.76, y: bounds.y + bounds.height * 0.72 };
  const pause = (ms: number) => setTimeout(ms, undefined, { signal });
  if (options.visible !== false) await page.evaluate(({ id, position }) => {
    const pointer = document.createElement('div');
    pointer.id = id;
    pointer.setAttribute('aria-hidden', 'true');
    pointer.style.cssText = `position:fixed;left:0;top:0;width:28px;height:34px;pointer-events:none;z-index:2147483647;transform:translate(${position.x}px,${position.y}px);filter:drop-shadow(0 2px 2px #0006)`;
    pointer.innerHTML = '<svg viewBox="0 0 28 34" width="28" height="34"><path d="M3 2 L3 26 L9 20 L14 31 L19 29 L14 18 L24 18 Z" fill="white" stroke="#183c36" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    document.documentElement.append(pointer);
  }, { id, position });

  const move = async (target: { x: number; y: number }) => {
    const start = position;
    const distance = Math.hypot(target.x - start.x, target.y - start.y);
    const duration = Math.min(780, Math.max(260, 200 + distance * 0.65));
    const steps = Math.ceil(duration / 24);
    const bend = Math.min(55, distance * 0.12);
    for (let i = 1; i <= steps; i++) {
      signal.throwIfAborted();
      const t = i / steps;
      const eased = t * t * (3 - 2 * t);
      const arc = Math.sin(Math.PI * eased) * bend;
      position = { x: start.x + (target.x - start.x) * eased, y: start.y + (target.y - start.y) * eased - arc };
      await page.mouse.move(position.x, position.y);
      options.onCursor?.({x:(position.x-bounds.x)/bounds.width,y:(position.y-bounds.y)/bounds.height,action:'move'});
      await page.evaluate(({ id, position }) => {
        const pointer = document.getElementById(id);
        if (pointer) pointer.style.transform = `translate(${position.x}px,${position.y}px)`;
      }, { id, position });
      await pause(duration / steps);
    }
    return { x: (target.x - bounds.x) / bounds.width, y: (target.y - bounds.y) / bounds.height };
  };

  const approach = async (locator: Locator) => {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) throw new Error('The interaction target is not visible.');
    const left = Math.max(box.x, bounds.x), right = Math.min(box.x + box.width, bounds.x + bounds.width);
    const top = Math.max(box.y, bounds.y), bottom = Math.min(box.y + box.height, bounds.y + bounds.height);
    if (right <= left || bottom <= top) throw new Error('The interaction target is outside the approved recording region.');
    const target = { x: left + (right - left) * 0.48, y: top + (bottom - top) * 0.52 };
    const normalized = await move(target);
    await pause(160);
    return { normalized, clickPosition: { x: target.x - box.x, y: target.y - box.y } };
  };

  const press = async (locator: Locator, clickPosition: { x: number; y: number }) => {
    await page.evaluate((id) => {
      const pointer = document.getElementById(id);
      pointer?.animate([{ scale: '1' }, { scale: '0.85' }, { scale: '1' }], { duration: 230 });
    }, id);
    options.onCursor?.({x:(position.x-bounds.x)/bounds.width,y:(position.y-bounds.y)/bounds.height,action:'click'});
    await locator.click({ position: clickPosition, delay: 70 });
  };

  return {
    approach, press, pause,
    position: () => ({x:(position.x-bounds.x)/bounds.width,y:(position.y-bounds.y)/bounds.height}),
    async type(locator: Locator, text: string, clickPosition: { x: number; y: number }) {
      await press(locator, clickPosition);
      await locator.press('ControlOrMeta+A');
      for (const [index, char] of [...text].entries()) {
        signal.throwIfAborted();
        await locator.pressSequentially(char);
        await pause(42 + (index * 17 % 43) + (/[ ,.!?]/.test(char) ? 65 : 0));
      }
    },
    async scroll(deltaY: number) {
      let previous = 0;
      for (let i = 1; i <= 22; i++) {
        const t = i / 22;
        const next = Math.round(deltaY * (t * t * (3 - 2 * t)));
        await page.mouse.wheel(0, next - previous);
        previous = next;
        await pause(23);
      }
      await pause(180);
    },
  };
}
