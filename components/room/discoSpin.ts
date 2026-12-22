export const BASE_DISCO_SPIN = 0.38; // rad/s
const MAX_DISCO_FLICK = 3.0;
export const MAX_DISCO_GRAB = 1.65;
const FRICTION = 1.45; // exponential decay per second

export type DiscoSpin = { angle: number; velocity: number };
export const newDiscoSpin = (): DiscoSpin => ({ angle: 0, velocity: BASE_DISCO_SPIN });

// Integrate angular displacement and friction together, independent of display refresh rate.
export function stepDiscoSpin(spin: DiscoSpin, seconds: number) {
  const friction = Math.exp(-FRICTION * seconds);
  const excess = spin.velocity - BASE_DISCO_SPIN;
  spin.angle += BASE_DISCO_SPIN * seconds + excess * (1 - friction) / FRICTION;
  spin.velocity = BASE_DISCO_SPIN + excess * friction;
}

export function releaseDiscoSpin(spin: DiscoSpin, radians: number, milliseconds: number, idle: number) {
  const velocity = milliseconds > 0 && idle < 140 ? radians * 1000 / milliseconds : 0;
  spin.velocity = velocity ? Math.min(MAX_DISCO_FLICK, Math.max(-MAX_DISCO_FLICK, velocity)) : BASE_DISCO_SPIN;
}
