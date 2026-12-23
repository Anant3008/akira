export const maxBrowserFrames = 4;
export const maxBrowserVideoBytes = 16 * 1024 * 1024;
export const maxBrowserVideoMs = 12_000;

export function browserFrameName(id: string, index: number): string {
  return `${id}-${index}.png`;
}

export function browserVideoName(id: string): string {
  return `${id}-screen.webm`;
}
