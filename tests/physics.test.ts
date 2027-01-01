import { test } from "node:test";
import assert from "node:assert/strict";
import { body, dragSupportHeight, nudge, overlaps, rope, ROOM, sphereBox, stepBody, stepRope, swing, tearCheck, tearState, TEAR_AT, type V3 } from "@/components/room/physics";
import { COLLIDERS, FIXTURE_DROP, FIXTURE_R, KEEP_OUT, LAMPS, PROPS } from "@/components/room/layout";
import { arcadeToWorld, FOV, STATIONS, SURFACES, poseFor, type StationId } from "@/components/room/stations";

const DT = 1 / 60;
const run = (s: number, f: () => void) => {
  for (let t = 0; t < s; t += DT) f();
};

test("sphereBox pushes out along the nearest face, also for rotated boxes and centres inside", () => {
  const out: V3 = [0, 0, 0];
  assert.equal(sphereBox([0, 2, 0], 0.1, { c: [0, 0, 0], h: [1, 1, 1], rotY: 0 }, out), 0);
  const d = sphereBox([0, 1.05, 0], 0.1, { c: [0, 0, 0], h: [1, 1, 1], rotY: 0.7 }, out);
  assert.ok(Math.abs(d - 0.05) < 1e-9 && Math.abs(out[1] - 1) < 1e-9);
  // Inside, nearest face is +x of a box turned 90°: local +x is world -z.
  const inside = sphereBox([0, 0, -0.9], 0.1, { c: [0, 0, 0], h: [1, 1, 1], rotY: Math.PI / 2 }, out);
  assert.ok(inside > 0.1 && out[2] < -0.99, JSON.stringify(out));
});

test("every prop starts at rest: not inside furniture, not inside a station keep-out, inside the room", () => {
  const out: V3 = [0, 0, 0];
  for (const p of PROPS) {
    for (const b of COLLIDERS) assert.ok(sphereBox(p.home, p.r, b, out) < 0.003, `${p.id} intersects a collider`);
    for (const k of KEEP_OUT) assert.ok(!overlaps(p.home, p.r, k), `${p.id} starts in a keep-out`);
    assert.ok(p.home[0] - p.r >= ROOM.minX && p.home[0] + p.r <= ROOM.maxX && p.home[2] + p.r <= ROOM.maxZ);
  }
  assert.ok(PROPS.length >= 6 && PROPS.length <= 8, "STEVE-SPEC: 6-8 grabbable props");
});

test("each prop, dropped from its home, settles back in place and sleeps", () => {
  for (const p of PROPS) {
    const b = body(p.home, p.r);
    b.asleep = false;
    let t = 0;
    while (!b.asleep && t < 3) {
      stepBody(b, DT, COLLIDERS, KEEP_OUT);
      t += DT;
    }
    assert.ok(b.asleep, `${p.id} sleeps`);
    assert.ok(Math.hypot(b.p[0] - p.home[0], b.p[1] - p.home[1], b.p[2] - p.home[2]) < 0.05, `${p.id} stays home`);
  }
});

test("a prop released in front of a screen slides out of the keep-out within ~0.5 s", () => {
  const cases: V3[] = [
    [0.3, 1.1, -2.3], // floating in front of the monitor
    [0.3, 0.83, -2.25], // on the desk right under the screen is fine...
    KEEP_OUT[0].c, // in front of the arcade screen
    KEEP_OUT[2].c, // in front of the whiteboard
  ];
  for (const [i, start] of cases.entries()) {
    const b = body(start, 0.05);
    b.asleep = false;
    let t = 0;
    while (KEEP_OUT.some((k) => overlaps(b.p, b.r, k)) && t < 2) {
      stepBody(b, DT, COLLIDERS, KEEP_OUT);
      t += DT;
    }
    assert.ok(t <= 0.8, `case ${i}: out in ${t.toFixed(2)} s`);
  }
});

test("a hard throw stays inside the room and comes to rest", () => {
  for (const v of [[9, 4, 0], [-9, 2, 3], [0, 6, 9], [3, -5, -9]] as V3[]) {
    const b = body([0, 1.2, 0], 0.06);
    b.asleep = false;
    b.v = [...v];
    run(8, () => stepBody(b, DT, COLLIDERS, KEEP_OUT));
    assert.ok(b.asleep, `rests after ${v}`);
    assert.ok(b.p[0] >= ROOM.minX && b.p[0] <= ROOM.maxX && b.p[2] >= ROOM.minZ && b.p[2] <= ROOM.maxZ && b.p[1] >= 0.059);
  }
});

test("a held prop follows the pointer and keeps the throw velocity on release", () => {
  const b = body([0, 0.1, 0], 0.05);
  b.held = true;
  b.asleep = false;
  const target: V3 = [0.5, 1, 0];
  run(0.5, () => stepBody(b, DT, COLLIDERS, KEEP_OUT, target));
  assert.ok(Math.hypot(b.p[0] - 0.5, b.p[1] - 1, b.p[2]) < 0.02);
  target[0] = 1;
  run(0.05, () => stepBody(b, DT, COLLIDERS, KEEP_OUT, target));
  b.held = false;
  assert.ok(b.v[0] > 1, "released moving right");
});

const fixtureY = (r: ReturnType<typeof rope>) => r.p[r.p.length - 1][1];

test("a lamp hangs at its rest length, swings when nudged, then settles and sleeps", () => {
  const r = rope([0, 3, 0], 0.5, 6);
  r.asleep = false;
  run(1, () => stepRope(r, DT));
  assert.ok(Math.abs(fixtureY(r) - 2.5) < 0.01);
  nudge(r, [1.2, 0, 0]);
  let maxSwing = 0;
  run(1, () => {
    stepRope(r, DT);
    maxSwing = Math.max(maxSwing, swing(r));
  });
  assert.ok(maxSwing > 0.08, `swings ${maxSwing}`);
  run(40, () => stepRope(r, DT));
  assert.ok(r.asleep, "sleeps when still");
});

/** Drag the fixture to `to` (linear over `move` s), hold for `hold` s; returns whether it tore. */
function pull(to: V3, move: number, hold: number, tearAt = TEAR_AT.mouse) {
  const r = rope([0, 3, 0], 0.55, 6);
  r.asleep = false;
  const s = tearState();
  const from = [...r.p[r.p.length - 1]] as V3;
  let prevDist = 0.55;
  for (let t = 0; t < move + hold; t += DT) {
    const k = Math.min(1, t / move);
    const grab: V3 = [0, 1, 2].map((i) => from[i] + (to[i] - from[i]) * k) as V3;
    stepRope(r, DT, grab, tearAt);
    const dist = Math.hypot(grab[0], grab[1] - 3, grab[2]);
    const ev = tearCheck(s, r.demand, (dist - prevDist) / DT, tearAt, DT);
    prevDist = dist;
    if (ev === "tear") return { tore: true, r };
  }
  return { tore: false, r };
}

test("tear rule: swinging and quick clicks never tear; a held strong pull or a sharp yank does", () => {
  assert.equal(pull([0.35, 2.45, 0], 0.4, 2).tore, false, "a wide sideways swing");
  assert.equal(pull([0, 2.4, 0], 0.08, 0.05).tore, false, "a click that barely moves");
  assert.equal(pull([0, 2.3, 0], 0.3, 2).tore, false, "a firm pull below the threshold");
  const held = pull([0, 3 - 0.55 * 1.7, 0], 0.4, 1);
  assert.equal(held.tore, true, "held past the threshold");
  // The cable visibly stretched, but no more than ~15 %.
  const len = held.r.p.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - held.r.p[i][0], p[1] - held.r.p[i][1], p[2] - held.r.p[i][2]), 0);
  assert.ok(len > 0.55 * 1.08 && len < 0.55 * 1.17, `stretched to ${(len / 0.55).toFixed(3)}`);
  assert.equal(pull([0, 3 - 0.55 * 1.7, 0], 0.4, 1, TEAR_AT.touch).tore, false, "touch needs a harder pull");
  assert.equal(pull([0, 3 - 0.55 * 1.9, 0], 0.05, 0).tore, true, "a sharp yank (~10 m/s)");
});

test("tearCheck warns once at 70 % before tearing", () => {
  const s = tearState();
  assert.equal(tearCheck(s, 0.3, 0, 0.6, DT), null);
  assert.equal(tearCheck(s, 0.43, 0, 0.6, DT), "warn");
  assert.equal(tearCheck(s, 0.45, 0, 0.6, DT), null);
  assert.equal(tearCheck(s, 0.1, 0, 0.6, DT), null);
  assert.equal(tearCheck(s, 0.5, 0, 0.6, DT), "warn", "warns again after easing off");
});

// --- Lamps never block a station or a camera flight --------------------------------

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Closest distance between segments p1-q1 and p2-q2 (sampled; plenty for a layout check). */
function segDist(p1: V3, q1: V3, p2: V3, q2: V3) {
  let best = Infinity;
  for (let i = 0; i <= 40; i++) {
    const a: V3 = [0, 1, 2].map((k) => p1[k] + ((q1[k] - p1[k]) * i) / 40) as V3;
    const d = sub(q2, p2);
    const t = Math.max(0, Math.min(1, dot(sub(a, p2), d) / (dot(d, d) || 1)));
    const c: V3 = [0, 1, 2].map((k) => p2[k] + d[k] * t) as V3;
    best = Math.min(best, Math.hypot(...sub(a, c)));
  }
  return best;
}
function corners(id: StationId): V3[] {
  const s = SURFACES[id];
  const right: V3 = [s.up[1] * s.normal[2] - s.up[2] * s.normal[1], s.up[2] * s.normal[0] - s.up[0] * s.normal[2], s.up[0] * s.normal[1] - s.up[1] * s.normal[0]];
  return [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, b]) => [0, 1, 2].map((k) => s.center[k] + (right[k] * a * s.w) / 2 + (s.up[k] * b * s.h) / 2) as V3);
}

for (const [w, h] of [[1280, 800], [844, 390], [390, 844], [820, 1180], [1180, 820]]) {
  test(`pendant lamps stay out of every station view and camera flight at ${w}x${h}`, () => {
    const SWING = 0.12; // a settled-but-nudged lamp
    const overview = poseFor(null, w, h, FOV).position as V3;
    for (const lamp of LAMPS) {
      const top = lamp.anchor;
      const bottom: V3 = [top[0], top[1] - lamp.length - FIXTURE_DROP, top[2]];
      const clear = FIXTURE_R + SWING;
      for (const id of STATIONS) {
        const cam = poseFor(id, w, h, FOV).position as V3;
        for (const c of corners(id)) {
          assert.ok(segDist(cam, c, top, bottom) > clear, `${lamp.id} blocks ${id} from its own view`);
          assert.ok(segDist(overview, c, top, bottom) > clear, `${lamp.id} blocks ${id} from the overview`);
        }
        assert.ok(segDist(overview, cam, top, bottom) > clear + 0.1, `${lamp.id} is in the flight to ${id}`);
      }
    }
  });
}

test("drag height uses the desk, arcade and rotated furniture only when supporting the prop", () => {
  for (const id of ["controller", "mug"]) {
    const prop = PROPS.find((p) => p.id === id)!;
    assert.ok(Math.abs(dragSupportHeight(prop.home, prop.r, COLLIDERS) - prop.home[1]) < 1e-6, id);
  }
  // Keep the original cabinet support probe even though its decoration is fixed.
  const cabinet = arcadeToWorld([0.17, 1.92 + 0.055, -0.12]);
  assert.ok(Math.abs(dragSupportHeight(cabinet, 0.055, COLLIDERS) - cabinet[1]) < 1e-6);
  const rotated = { c: [0, .5, 0], h: [1, .1, .2], rotY: Math.PI / 2 } as const;
  const box = { c: [...rotated.c] as V3, h: [...rotated.h] as V3, rotY: rotated.rotY };
  assert.equal(dragSupportHeight([0, .7, -.8], .1, [box]), .7);
  assert.equal(dragSupportHeight([.8, .7, 0], .1, [box]), .1);
  assert.equal(dragSupportHeight([0, 1.3, -.8], .1, [box]), .1);
  assert.equal(dragSupportHeight([0, .45, -.8], .1, [box]), .1);
});

test("a dragged prop held at tabletop height falls when released past the edge", () => {
  const box = { c: [0, .5, 0] as V3, h: [1, .1, .2] as V3, rotY: 0 };
  const prop = body([0, .7, 0], .1);
  prop.asleep = false;
  prop.held = true;
  const height = dragSupportHeight(prop.p, prop.r, [box]);
  for (let n = 0; n < 240; n++) stepBody(prop, 1 / 240, [box], [], [0, height, .8]);
  assert.ok(prop.p[2] > .7 && Math.abs(prop.p[1] - height) < .01);
  prop.held = false;
  for (let n = 0; n < 240; n++) stepBody(prop, 1 / 240, [box], []);
  assert.ok(prop.p[1] < .2);
});
