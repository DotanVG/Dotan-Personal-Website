import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLIDERS, KEEP_OUT, PROPS } from "@/components/room/layout";
import { body, ROOM, RUG, sphereBox, stepBody, type Body, type V3 } from "@/components/room/physics";

const ball = PROPS.find(p => p.kind === "ball")!;
const DT = 1 / 240;

function drop(x: number, z: number, height: number, material: Body["material"], speed = 0) {
  const b = body([x, ball.r + height, z], ball.r, material);
  b.asleep = false;
  b.v[1] = speed;
  const apices: number[] = [];
  for (let i = 0; i < 5 / DT && !b.asleep; i++) {
    const previousV = b.v[1];
    stepBody(b, DT, COLLIDERS, KEEP_OUT);
    if (previousV > 0 && b.v[1] <= 0) apices.push(b.p[1] - b.r);
    assert.ok(b.p[1] >= b.r && b.p[1] <= ROOM.maxY - b.r, "room shell contains the ball");
    for (const collider of COLLIDERS) assert.ok(sphereBox(b.p, b.r, collider, [0, 0, 0]) < 1e-6);
  }
  assert.ok(b.asleep, "rebounds decay to sleep in under five seconds");
  assert.equal(b.p[1], b.r);
  assert.deepEqual(b.v, [0, 0, 0]);
  return apices;
}

test("basketball rebounds about 60% of a hard-floor drop and visibly softer on the rug", () => {
  // Same clear spot along Z; the positive edge is on wood and the middle is carpet.
  const woodZ = RUG.z + RUG.depth / 2 + 0.4;
  for (const height of [0.45, 1, 1.6]) {
    const [hard, ...later] = drop(RUG.x, woodZ, height, "basketball");
    const [rug] = drop(RUG.x, RUG.z, height, "basketball");
    const [ordinary] = drop(RUG.x, woodZ, height, "default");
    assert.ok(hard > height * .57 && hard < height * .68, `wood rebound ${hard} from ${height}`);
    assert.ok(rug > height * .36 && rug < height * .46, `rug rebound ${rug} from ${height}`);
    assert.ok(ordinary > height * .06 && ordinary < height * .12, `unchanged prop rebound ${ordinary}`);
    assert.ok(later.length >= 2);
    const heights = [hard, ...later];
    assert.ok(later.every((h, i) => h < heights[i] * .70), "successive bounces lose energy");
  }
});

test("a basketball slam can rebound, but a grounded throw rolls without vertical jitter", () => {
  const woodZ = RUG.z + RUG.depth / 2 + 0.4;
  const [slam] = drop(RUG.x, woodZ, 0.45, "basketball", -4);
  assert.ok(slam > .73 && slam < .86, `slam first bounce ${slam}`);
  const roll = body([RUG.x, ball.r, woodZ], ball.r, "basketball");
  roll.asleep = false;
  roll.v = [1, 0, 0];
  for (let i = 0; i < 4 / DT && !roll.asleep; i++) {
    stepBody(roll, DT, COLLIDERS, KEEP_OUT);
    assert.equal(roll.p[1], roll.r);
  }
  assert.ok(roll.asleep);
  assert.ok(roll.p[0] > RUG.x + .29 && roll.p[0] < RUG.x + .33);
});

test("basketball keeps ordinary hold, wall, and furniture response", () => {
  for (const scenario of [
    { p: [RUG.x, ball.r, .4] as V3, v: [0, -2, 0] as V3, held: true, target: [RUG.x, ball.r - 1, .4] as V3, boxes: [] },
    { p: [ROOM.minX + ball.r + .003, .5, 0] as V3, v: [-2, 0, 0] as V3, held: false, boxes: [] },
    { p: [0, .5 + ball.r + .003, 0] as V3, v: [0, -2, 0] as V3, held: false, boxes: [{ c: [0, .45, 0] as V3, h: [.5, .05, .5] as V3, rotY: 0 }] },
  ]) {
    const responses = (["default", "basketball"] as const).map(material => {
      const b = body(scenario.p, ball.r, material);
      b.asleep = false;
      b.held = scenario.held;
      b.v = [...scenario.v];
      stepBody(b, DT, scenario.boxes, [], scenario.target);
      return [b.p, b.v];
    });
    assert.deepEqual(responses[1], responses[0]);
  }
});
