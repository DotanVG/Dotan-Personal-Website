import type { Body, V3 } from "./physics";

// Left wall, in front of and left of the arcade. Geometry and simulation share this center.
export const HOOP = {
  center: [-3.14, 1.78, -1.45] as V3,
  rim: 0.245,
  wire: 0.017,
  wall: -3.6,
} as const;

export type HoopPass = { entered: boolean };
export type HoopScore = { total: number };

/** Ball-only sphere/torus contact. Resolve against the nearest point on the rim's centerline. */
export function collideRim(ball: Body) {
  const [x, y, z] = HOOP.center;
  const dx = ball.p[0] - x, dz = ball.p[2] - z, dy = ball.p[1] - y;
  const radial = Math.hypot(dx, dz);
  if (radial < 1e-8) return false;
  const size = ball.r + HOOP.wire;
  const ringOffset = radial - HOOP.rim;
  const distance = Math.hypot(ringOffset, dy);
  if (distance >= size) return false;
  const nx = distance > 1e-8 ? dx / radial * ringOffset / distance : 0;
  const ny = distance > 1e-8 ? dy / distance : ball.v[1] > 0 ? -1 : 1;
  const nz = distance > 1e-8 ? dz / radial * ringOffset / distance : 0;
  const depth = size - distance;
  ball.p[0] += nx * depth;
  ball.p[1] += ny * depth;
  ball.p[2] += nz * depth;
  const speed = ball.v[0] * nx + ball.v[1] * ny + ball.v[2] * nz;
  if (speed < 0) {
    const impulse = -speed * 1.55;
    ball.v[0] += nx * impulse;
    ball.v[1] += ny * impulse;
    ball.v[2] += nz * impulse;
  }
  return true;
}

/** Score once after the entire released ball traverses the opening downwards. */
export function trackHoopPass(pass: HoopPass, before: V3, after: V3, radius: number, held: boolean, rimHit: boolean) {
  const [x, y, z] = HOOP.center;
  const open = HOOP.rim - HOOP.wire - radius;
  if (held || rimHit || open <= 0 || before[1] <= after[1]) {
    pass.entered = false;
    return false;
  }
  const inside = (px: number, pz: number) => Math.hypot(px - x, pz - z) <= open;
  const crossesInside = (level: number) => {
    const t = (before[1] - level) / (before[1] - after[1]);
    return inside(before[0] + (after[0] - before[0]) * t, before[2] + (after[2] - before[2]) * t);
  };
  const top = y + radius, bottom = y - radius;
  if (before[1] >= top && after[1] < top) pass.entered = crossesInside(top);
  if (!pass.entered) return false;
  if (before[1] >= bottom && after[1] < bottom) {
    pass.entered = false;
    return crossesInside(bottom);
  }
  if (after[1] < bottom || !inside(after[0], after[2])) pass.entered = false;
  return false;
}
