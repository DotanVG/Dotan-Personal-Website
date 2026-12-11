// Stylized wax convection. A blob heats at the bottom, rises, cools at the top and sinks.
export const LAVA_MIN_Y = -0.037;
export const LAVA_MAX_Y = 0.067;

export type Wax = {
  y: number; velocity: number; heat: number; phase: number; radius: number; x: number; z: number;
  seed: number; zone: number; rate: number; drift: number;
};

function nextRandom(wax: Wax) {
  wax.seed = (Math.imul(1664525, wax.seed) + 1013904223) >>> 0;
  return wax.seed / 2 ** 32;
}

export const lavaWax = (seed = 0x9174a): Wax[] => [
  { y: -0.027, velocity: 0, heat: 0.72, phase: 0.1, radius: 0.018, x: 0.008, z: 0 },
  { y: 0.035, velocity: 0, heat: 0.31, phase: 2.4, radius: 0.012, x: -0.009, z: 0.004 },
  { y: 0.054, velocity: 0, heat: 0.43, phase: 4.6, radius: 0.007, x: 0.006, z: -0.005 },
].map((blob, i) => ({ ...blob, seed: (seed + Math.imul(i + 1, 0x9e3779b9)) >>> 0, zone: -2, rate: 1, drift: 1 }));

/** Coordinates are in the lamp's own frame so the wax stays in the glass when thrown. */
export function stepWax(wax: Wax, delta: number) {
  const dt = Math.min(1 / 30, Math.max(0, delta));
  const progress = (wax.y - LAVA_MIN_Y) / (LAVA_MAX_Y - LAVA_MIN_Y);
  // The glass cools gradually above the midpoint; the heater is concentrated near the foot.
  const zone = progress < 0.34 ? -1 : progress > 0.70 ? 1 : 0;
  if (zone !== wax.zone) {
    wax.zone = zone;
    if (zone !== 0) {
      // A different residence time at the heater and the cool cap each pass.
      wax.rate = 0.66 + nextRandom(wax) * 0.74;
      wax.drift = 0.76 + nextRandom(wax) * 0.24;
    }
  }
  const targetHeat = zone < 0 ? 1 : zone > 0 ? 0 : wax.heat;
  wax.heat += (targetHeat - wax.heat) * Math.min(1, dt * (0.53 + wax.radius * 11) * wax.rate);
  wax.velocity += ((wax.heat - 0.5) * 0.080 - wax.velocity * 1.4) * dt;
  const nextY = wax.y + wax.velocity * dt;
  wax.y = Math.min(LAVA_MAX_Y, Math.max(LAVA_MIN_Y, nextY));
  if (wax.y !== nextY) wax.velocity = 0;
  wax.phase += dt * (0.65 + wax.radius * 8);
  const drift = Math.min(0.010, 0.020 - wax.radius * 0.50) * wax.drift;
  wax.x = (0.73 * Math.sin(wax.phase) + 0.27 * Math.sin(wax.phase * 1.61)) * drift;
  wax.z = Math.cos(wax.phase * 0.81 + wax.y * 15) * drift * 0.55;
}
