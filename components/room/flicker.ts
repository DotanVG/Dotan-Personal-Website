// Neon behaviour: a faint mains buzz all the time, and now and then a short stutter, the
// way old tubes do. Deterministic in time and seed, so every sign has its own rhythm.

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Seconds between possible stutters, per sign. */
export const FLICKER_PERIOD = 7;

/** Brightness multiplier around 1 (buzz within ±4 %, stutters dip to ~0.3). */
export function neonLevel(t: number, seed: number): number {
  const buzz = 1 + 0.025 * Math.sin(t * 46 + seed) + 0.015 * Math.sin(t * 83 + seed * 2.3) + 0.01 * Math.sin(t * 1.7 + seed);
  const epoch = Math.floor(t / FLICKER_PERIOD + seed * 0.37);
  // About half the windows stutter, at a random moment inside the window.
  if (hash(epoch + seed * 17) > 0.5) return buzz;
  const at = 0.5 + hash(epoch * 3.1 + seed) * (FLICKER_PERIOD - 1.5);
  const local = t - (epoch - seed * 0.37) * FLICKER_PERIOD - at;
  if (local < 0 || local > 0.5) return buzz;
  // Three uneven dips.
  const dip = (local < 0.06) || (local > 0.13 && local < 0.2) || (local > 0.31 && local < 0.36);
  return dip ? 0.3 + 0.15 * hash(epoch + local) : buzz;
}

/** A slow light breathing for the room's practicals (±amount). */
export const breathe = (t: number, period: number, amount: number) => 1 + amount * Math.sin((t * 2 * Math.PI) / period);
