// Tiny, allocation-free physics for the room: sphere props against the room shell and
// box colliders, and verlet ropes for the pendant lamps. Pure math so Node tests run it.
// Rapier would add ~600 kB of WASM for a handful of spheres; this is a few hundred lines.

export type V3 = [number, number, number];

/** An oriented box: yaw-only rotation is all the room furniture needs. */
export type ContactSurface = "floor" | "ceiling" | "wall" | "table" | "board" | "arcade" | "glass" | "metal" | "soft";
export type Contact = (surface: ContactSurface, normalSpeed: number) => void;
export type Box = { c: V3; h: V3; rotY: number; surface?: ContactSurface };

export const ROOM = { minX: -3.6, maxX: 3.6, minZ: -3, maxZ: 2.9, maxY: 3 };
export const GRAVITY = 9.81;
/** The rug is a floor material, not a raised collider. Render and contacts share its footprint. */
export const RUG = { x: 0.25, z: -1.05, width: 3, depth: 2 } as const;

export type Body = {
  p: V3;
  v: V3;
  r: number;
  /** Sleeping bodies are skipped entirely until woken. */
  asleep: boolean;
  still: number;
  grounded: boolean;
  held: boolean;
  material: "default" | "basketball";
};

export type RestingPropSources = Set<() => Body[]>;

export function body(p: V3, r: number, material: Body["material"] = "default"): Body {
  return { p: [...p], v: [0, 0, 0], r, asleep: true, still: 0, grounded: true, held: false, material };
}

const local: V3 = [0, 0, 0];
const n: V3 = [0, 0, 0];

/** Sphere against oriented box. Writes the push-out normal into `out` and returns the depth (<= 0: no contact). */
export function sphereBox(p: V3, r: number, b: Box, out: V3): number {
  const cos = Math.cos(b.rotY);
  const sin = Math.sin(b.rotY);
  const dx = p[0] - b.c[0];
  const dz = p[2] - b.c[2];
  // World -> box local (inverse yaw).
  local[0] = dx * cos - dz * sin;
  local[1] = p[1] - b.c[1];
  local[2] = dx * sin + dz * cos;
  const qx = Math.max(-b.h[0], Math.min(b.h[0], local[0]));
  const qy = Math.max(-b.h[1], Math.min(b.h[1], local[1]));
  const qz = Math.max(-b.h[2], Math.min(b.h[2], local[2]));
  let ex = local[0] - qx;
  let ey = local[1] - qy;
  let ez = local[2] - qz;
  let d = Math.hypot(ex, ey, ez);
  let depth: number;
  if (d > 1e-6) {
    if (d >= r) return 0;
    ex /= d; ey /= d; ez /= d;
    depth = r - d;
  } else {
    // Centre inside the box: leave by the nearest face.
    const px = b.h[0] - Math.abs(local[0]);
    const py = b.h[1] - Math.abs(local[1]);
    const pz = b.h[2] - Math.abs(local[2]);
    ex = ey = ez = 0;
    if (py <= px && py <= pz) { ey = Math.sign(local[1]) || 1; d = py; }
    else if (px <= pz) { ex = Math.sign(local[0]) || 1; d = px; }
    else { ez = Math.sign(local[2]) || 1; d = pz; }
    depth = d + r;
  }
  // Local -> world (yaw).
  out[0] = ex * cos + ez * sin;
  out[1] = ey;
  out[2] = -ex * sin + ez * cos;
  return depth;
}

/** Horizontal support under the prop's centre when a drag starts. Room floor is the fallback. */
export function dragSupportHeight(p: V3, r: number, boxes: readonly Box[]) {
  let height = r;
  const bottom = p[1] - r;
  for (const b of boxes) {
    const top = b.c[1] + b.h[1];
    // A small tolerance covers sleeping props and the distance from a tap's landing.
    if (top <= 0 || Math.abs(bottom - top) > 0.035) continue;
    const dx = p[0] - b.c[0], dz = p[2] - b.c[2];
    const cos = Math.cos(b.rotY), sin = Math.sin(b.rotY);
    if (Math.abs(dx * cos - dz * sin) <= b.h[0] && Math.abs(dx * sin + dz * cos) <= b.h[2]) {
      height = Math.max(height, top + r);
    }
  }
  return height;
}

/** True when the sphere overlaps the box at all. */
export const overlaps = (p: V3, r: number, b: Box) => sphereBox(p, r, b, n) > 0;

/**
 * Resolve one moving sphere against a sleeping prop. This keeps the resting obstacle
 * still, removes inward speed, and lets tangential pointer movement skirt the obstacle.
 * Use after existing room contacts; reject a correction that penetrates furniture.
 */
export function blockRestingProp(moving: Body, obstacle: Pick<Body, "p" | "r">, before: V3, boxes: Box[]): boolean {
  const x = moving.p[0] - obstacle.p[0], y = moving.p[1] - obstacle.p[1], z = moving.p[2] - obstacle.p[2];
  const d = Math.hypot(x, y, z), radii = moving.r + obstacle.r;
  if (d >= radii) return false;
  const bx = before[0] - obstacle.p[0], by = before[1] - obstacle.p[1], bz = before[2] - obstacle.p[2];
  const priorDistance = Math.hypot(bx, by, bz);
  const nx = d > 1e-6 ? x / d : priorDistance > 1e-6 ? bx / priorDistance : 1;
  const ny = d > 1e-6 ? y / d : priorDistance > 1e-6 ? by / priorDistance : 0;
  const nz = d > 1e-6 ? z / d : priorDistance > 1e-6 ? bz / priorDistance : 0;
  const pad = radii + 1e-5;
  const safe: V3 = [obstacle.p[0] + nx * pad, obstacle.p[1] + ny * pad, obstacle.p[2] + nz * pad];
  const r = moving.r;
  // A mostly horizontal floor/table drag should glance around, not ride over, an obstacle.
  // Keeping its elevation also prevents a radial push into the floor.
  if ((Math.abs(moving.p[1] - before[1]) < .01 || safe[1] < r) && moving.p[1] >= r) {
    const horizontal = Math.hypot(nx, nz);
    if (horizontal > 1e-6) {
      const shift = Math.sqrt(Math.max(0, pad * pad - y * y));
      safe[0] = obstacle.p[0] + nx / horizontal * shift;
      safe[1] = moving.p[1];
      safe[2] = obstacle.p[2] + nz / horizontal * shift;
    }
  }
  const fits = safe[1] >= r && safe[1] <= ROOM.maxY - r &&
    safe[0] >= ROOM.minX + r && safe[0] <= ROOM.maxX - r &&
    safe[2] >= ROOM.minZ + r && safe[2] <= ROOM.maxZ - r &&
    !boxes.some(box => sphereBox(safe, r, box, n) > 1e-6);
  if (!fits && priorDistance < radii - 1e-6) return false;
  const p = fits ? safe : before;
  moving.p[0] = p[0]; moving.p[1] = p[1]; moving.p[2] = p[2];
  const inward = Math.min(0, moving.v[0] * nx + moving.v[1] * ny + moving.v[2] * nz);
  moving.v[0] -= inward * nx; moving.v[1] -= inward * ny; moving.v[2] -= inward * nz;
  return true;
}

const RESTITUTION = 0.32;
const BALL_RESTITUTION = { hard: 0.8, rug: 0.65 } as const;

function restitutionFor(bd: Body, surface: ContactSurface) {
  // Only a free basketball hitting the room floor rebounds differently.
  // Furniture, walls and contact while dragging retain the original response.
  if (bd.material !== "basketball" || bd.held || surface !== "floor") return RESTITUTION;
  const onRug = Math.abs(bd.p[0] - RUG.x) <= RUG.width / 2 && Math.abs(bd.p[2] - RUG.z) <= RUG.depth / 2;
  return onRug ? BALL_RESTITUTION.rug : BALL_RESTITUTION.hard;
}
const SLEEP_SPEED = 0.03;
const SLEEP_AFTER = 0.35;

function collide(bd: Body, nx: number, ny: number, nz: number, depth: number, surface: ContactSurface, contact?: Contact) {
  bd.p[0] += nx * depth;
  bd.p[1] += ny * depth;
  bd.p[2] += nz * depth;
  const vn = bd.v[0] * nx + bd.v[1] * ny + bd.v[2] * nz;
  if (vn < 0) {
    // Report normal impact speed before restitution; tangent/keep-out corrections are not impacts.
    if (vn < -0.60) contact?.(surface, -vn);
    const restitution = restitutionFor(bd, surface);
    const k = (1 + restitution) * vn;
    bd.v[0] -= k * nx;
    bd.v[1] -= k * ny;
    bd.v[2] -= k * nz;
    // Small bounces die instead of jittering forever.
    if (ny > 0.6 && Math.abs(vn) < 0.6) bd.v[1] = Math.max(0, bd.v[1] - restitution * -vn);
  }
  if (ny > 0.6) bd.grounded = true;
}

/**
 * One step for a free (or held) body. Keep-out boxes push a released body sideways out
 * of a station's view within about half a second; held bodies may pass through them.
 */
export function stepBody(bd: Body, dt: number, boxes: Box[], keepOuts: Box[], target?: V3, contact?: Contact) {
  if (bd.asleep && !bd.held) return;
  if (bd.held && target) {
    // Critically damped pull towards the pointer; the velocity is what a release throws.
    for (let i = 0; i < 3; i++) {
      const want = (target[i] - bd.p[i]) * 16;
      bd.v[i] += (want - bd.v[i]) * Math.min(1, dt * 20);
    }
    const sp = Math.hypot(...bd.v);
    if (sp > 7) for (let i = 0; i < 3; i++) bd.v[i] *= 7 / sp;
  } else {
    bd.v[1] -= GRAVITY * dt;
    if (bd.grounded) {
      // Rolling / sliding friction.
      const f = Math.exp(-dt * 3.2);
      bd.v[0] *= f;
      bd.v[2] *= f;
    }
    for (const k of keepOuts) {
      const depth = sphereBox(bd.p, bd.r, k, n);
      if (depth <= 0) continue;
      // Sideways only: never up through a shelf, never into the screen.
      const h = Math.hypot(n[0], n[2]) || 1;
      const nx = n[1] > 0.9 || h < 0.2 ? 1 : n[0] / h;
      const nz = n[1] > 0.9 || h < 0.2 ? 0 : n[2] / h;
      const speed = Math.max(1.2, (depth + 0.05) / 0.4);
      bd.v[0] += (nx * speed - bd.v[0]) * Math.min(1, dt * 12);
      bd.v[2] += (nz * speed - bd.v[2]) * Math.min(1, dt * 12);
    }
  }
  bd.p[0] += bd.v[0] * dt;
  bd.p[1] += bd.v[1] * dt;
  bd.p[2] += bd.v[2] * dt;
  bd.grounded = false;
  // Room shell.
  const r = bd.r;
  if (bd.p[1] < r) collide(bd, 0, 1, 0, r - bd.p[1], "floor", contact);
  if (bd.p[1] > ROOM.maxY - r) collide(bd, 0, -1, 0, bd.p[1] - (ROOM.maxY - r), "ceiling", contact);
  if (bd.p[0] < ROOM.minX + r) collide(bd, 1, 0, 0, ROOM.minX + r - bd.p[0], "wall", contact);
  if (bd.p[0] > ROOM.maxX - r) collide(bd, -1, 0, 0, bd.p[0] - (ROOM.maxX - r), "wall", contact);
  if (bd.p[2] < ROOM.minZ + r) collide(bd, 0, 0, 1, ROOM.minZ + r - bd.p[2], "wall", contact);
  if (bd.p[2] > ROOM.maxZ - r) collide(bd, 0, 0, -1, bd.p[2] - (ROOM.maxZ - r), "wall", contact);
  for (const b of boxes) {
    const depth = sphereBox(bd.p, r, b, n);
    if (depth > 0) collide(bd, n[0], n[1], n[2], depth, b.surface ?? "table", contact);
  }
  if (bd.held) return;
  const speed = Math.hypot(...bd.v);
  const inKeepOut = keepOuts.some((k) => overlaps(bd.p, r, k));
  bd.still = speed < SLEEP_SPEED && bd.grounded && !inKeepOut ? bd.still + dt : 0;
  if (bd.still > SLEEP_AFTER) {
    bd.asleep = true;
    bd.v[0] = bd.v[1] = bd.v[2] = 0;
  }
}

// ---------------------------------------------------------------------------
// Verlet rope: point 0 is the ceiling anchor, the last point is the lamp fixture.

export type Rope = {
  anchor: V3;
  seg: number;
  p: V3[];
  prev: V3[];
  /** Pull demanded by the pointer beyond the rest length (0.1 = 10 % longer). */
  demand: number;
  attached: boolean;
  asleep: boolean;
  still: number;
};

export function rope(anchor: V3, length: number, segments: number): Rope {
  const p: V3[] = [];
  for (let i = 0; i <= segments; i++) p.push([anchor[0], anchor[1] - (length * i) / segments, anchor[2]]);
  return { anchor: [...anchor], seg: length / segments, p, prev: p.map((q) => [...q] as V3), demand: 0, attached: true, asleep: true, still: 0 };
}

export const ropeLength = (r: Rope) => r.seg * (r.p.length - 1);

/** The cable is this much longer (15 %) when the pull reaches the tear threshold. */
export const MAX_STRETCH = 0.15;
/** Tear threshold: how far past the cable's reach the pointer must pull, as a fraction of its length. */
export const TEAR_AT = { mouse: 0.6, touch: 0.75 };

/**
 * Step the rope. With `grab`, the fixture is pulled towards it. `demand` reports how far
 * the pointer pulls past the rest length; the cable stretches in proportion, up to
 * MAX_STRETCH at the tear threshold, so the stretch itself is the feedback.
 */
export function stepRope(r: Rope, dt: number, grab?: V3, tearAt = TEAR_AT.mouse, floorY = 0) {
  if (r.asleep && !grab) return;
  const last = r.p.length - 1;
  const damp = Math.exp(-dt * (r.attached ? 0.9 : 2.5));
  const g = GRAVITY * dt * dt;
  for (let i = r.attached ? 1 : 0; i <= last; i++) {
    const p = r.p[i];
    const q = r.prev[i];
    const vx = (p[0] - q[0]) * damp;
    const vy = (p[1] - q[1]) * damp;
    const vz = (p[2] - q[2]) * damp;
    q[0] = p[0]; q[1] = p[1]; q[2] = p[2];
    p[0] += vx;
    p[1] += vy - g;
    p[2] += vz;
  }
  let seg = r.seg;
  r.demand = 0;
  if (grab && r.attached) {
    const d = Math.hypot(grab[0] - r.anchor[0], grab[1] - r.anchor[1], grab[2] - r.anchor[2]);
    const L = ropeLength(r);
    r.demand = Math.max(0, d / L - 1);
    seg = r.seg * (1 + MAX_STRETCH * Math.min(1, r.demand / tearAt));
  }
  if (grab) {
    const f = r.p[last];
    // Follow the pointer closely; the cable limit below wins at full stretch.
    for (let k = 0; k < 3; k++) f[k] += (grab[k] - f[k]) * Math.min(1, dt * 30);
  }
  for (let it = 0; it < 12; it++) {
    if (r.attached) r.p[0] = [...r.anchor];
    for (let i = 0; i < last; i++) {
      const a = r.p[i];
      const b = r.p[i + 1];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = b[2] - a[2];
      const d = Math.hypot(dx, dy, dz) || 1e-6;
      const diff = (d - seg) / d;
      // Anchor and (when held) the fixture are heavy; the cable gives way.
      const wa = i === 0 && r.attached ? 0 : 1;
      const wb = i + 1 === last ? (grab ? 0.05 : 0.35) : 1;
      const s = diff / (wa + wb || 1);
      a[0] += dx * s * wa; a[1] += dy * s * wa; a[2] += dz * s * wa;
      b[0] -= dx * s * wb; b[1] -= dy * s * wb; b[2] -= dz * s * wb;
    }
    if (grab && r.attached) {
      // The cable is the hard limit: the fixture never gets farther than its stretched length.
      const f = r.p[last];
      const dx = f[0] - r.anchor[0];
      const dy = f[1] - r.anchor[1];
      const dz = f[2] - r.anchor[2];
      const d = Math.hypot(dx, dy, dz);
      const max = seg * last;
      if (d > max) {
        f[0] = r.anchor[0] + (dx * max) / d;
        f[1] = r.anchor[1] + (dy * max) / d;
        f[2] = r.anchor[2] + (dz * max) / d;
      }
    }
    for (const p of r.p) if (p[1] < floorY) p[1] = floorY;
  }
  // Floor friction for a fallen lamp.
  if (!r.attached) for (let i = 0; i <= last; i++) if (r.p[i][1] <= floorY + 1e-4) {
    r.prev[i][0] += (r.p[i][0] - r.prev[i][0]) * 0.3;
    r.prev[i][2] += (r.p[i][2] - r.prev[i][2]) * 0.3;
    r.prev[i][1] = r.p[i][1];
  }
  const f = r.p[last];
  const pv = r.prev[last];
  const speed = Math.hypot(f[0] - pv[0], f[1] - pv[1], f[2] - pv[2]) / Math.max(dt, 1e-4);
  r.still = !grab && speed < 0.01 ? r.still + dt : 0;
  if (r.still > 0.6) r.asleep = true;
}

/** Horizontal swing of the fixture away from straight below the anchor, in metres. */
export function swing(r: Rope): number {
  const f = r.p[r.p.length - 1];
  return Math.hypot(f[0] - r.anchor[0], f[2] - r.anchor[2]);
}

/** Give the fixture a push (a click or a hover nudge): a velocity in m/s. */
export function nudge(r: Rope, v: V3, dt = 1 / 60) {
  const i = r.p.length - 1;
  for (let k = 0; k < 3; k++) r.prev[i][k] = r.p[i][k] - v[k] * dt;
  r.asleep = false;
  r.still = 0;
}

// ---------------------------------------------------------------------------
// Tear rule (STEVE-SPEC §3): over the threshold for ~0.3 s, or a sharp fling.

export type TearState = { over: number; warned: boolean };
export const tearState = (): TearState => ({ over: 0, warned: false });
export const TEAR_HOLD_S = 0.3;
/** Speed (m/s) at which the pointer moves away from the anchor that counts as a fling, when also pulling past half the threshold. */
export const FLING_SPEED = 9;

export type TearEvent = "warn" | "tear" | null;

export function tearCheck(s: TearState, demand: number, pullSpeed: number, threshold: number, dt: number): TearEvent {
  if (demand >= threshold) s.over += dt;
  else s.over = 0;
  if (s.over >= TEAR_HOLD_S || (pullSpeed >= FLING_SPEED && demand >= threshold * 0.5)) return "tear";
  const warn = demand >= threshold * 0.7;
  if (warn && !s.warned) {
    s.warned = true;
    return "warn";
  }
  if (!warn) s.warned = false;
  return null;
}
