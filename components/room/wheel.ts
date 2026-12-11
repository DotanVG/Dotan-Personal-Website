/** Wheel deltas add up inside one burst; a lone tiny delta (trackpad touch, noise) never counts as a deliberate scroll. */
export const WHEEL_MIN = 20; // px of accumulated deltaY before a station opens or closes
export const WHEEL_BURST_MS = 120; // a longer pause, or a reversal, starts the sum again

export type WheelSum = { sum: number; at: number };

/** deltaY in px: line and page modes (Firefox mice) are scaled to roughly the pixels they scroll. */
export function wheelPx(deltaY: number, deltaMode: number, pageHeight: number) {
  return deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? pageHeight : 1);
}

export function wheelStep(prev: WheelSum, px: number, now: number): WheelSum {
  const same = now - prev.at <= WHEEL_BURST_MS && Math.sign(prev.sum) === Math.sign(px);
  return { sum: same ? prev.sum + px : px, at: now };
}
