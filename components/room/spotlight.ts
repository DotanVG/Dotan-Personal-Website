export const SPOTLIGHT_SECONDS = 0.15;

/** Bounded linear transition, with no residual animation in reduced motion. */
export function spotlightStep(value: number, on: boolean, delta: number, reduced: boolean): number {
  if (reduced) return on ? 1 : 0;
  const step = delta / SPOTLIGHT_SECONDS;
  return on ? Math.min(1, value + step) : Math.max(0, value - step);
}
