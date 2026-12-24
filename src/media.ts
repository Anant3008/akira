export const maxBrowserFrames = 4;
export const maxBrowserVideoBytes = 64 * 1024 * 1024;
export const maxBrowserVideoMs = 60_000;

export function browserFrameName(id: string, index: number): string {
  return `${id}-${index}.png`;
}

export function browserVideoName(id: string): string {
  return `${id}-screen.webm`;
}
