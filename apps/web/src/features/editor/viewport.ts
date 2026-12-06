import type { Bounds } from "@makam/domain";

/** Screen = world (mm) × scale + offset. */
export interface Viewport {
  scale: number;
  x: number;
  y: number;
}

export const MIN_SCALE = 0.02;
export const MAX_SCALE = 3;

export const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

/** Viewport that fits the given bounds into a w × h area with a margin. */
export function fitViewport(b: Bounds, width: number, height: number, marginPx = 60): Viewport {
  const bw = Math.max(1, b.maxX - b.minX);
  const bh = Math.max(1, b.maxY - b.minY);
  const scale = clampScale(Math.min((width - 2 * marginPx) / bw, (height - 2 * marginPx) / bh));
  return {
    scale,
    x: width / 2 - ((b.minX + b.maxX) / 2) * scale,
    y: height / 2 - ((b.minY + b.maxY) / 2) * scale,
  };
}

