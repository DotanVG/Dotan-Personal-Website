import assert from "node:assert/strict";
import { test } from "node:test";
import { blockRestingProp, body, stepBody, type V3 } from "@/components/room/physics";

test("a held basketball cannot pass through a fallen lamp approached from either side", () => {
  const lamp = body([0, .13, 0], .13);
  for (const side of [-1, 1]) {
    const ball = body([side * .6, .11, 0], .11);
    ball.held = true;
    for (let i = 0; i < 280; i++) {
      const before: V3 = [...ball.p];
      stepBody(ball, 1 / 240, [], [], [-side * .6, .11, 0]);
      blockRestingProp(ball, lamp, before, []);
      assert.ok(Math.hypot(ball.p[0], ball.p[1] - .13, ball.p[2]) >= .24 - 1e-6);
      assert.ok(ball.p[1] >= .11);
    }
    assert.ok(side * ball.p[0] < .27 && side * ball.p[0] > .22);
    assert.deepEqual(lamp.p, [0, .13, 0]);
  }
});

test("barely grazing a resting prop allows movement alongside it", () => {
  const resting = body([0, .11, 0], .11);
  const moving = body([.215, .11, .025], .11);
  moving.v = [-.6, 0, 2];
  assert.ok(blockRestingProp(moving, resting, [.23, .11, 0], []));
  assert.ok(moving.v[2] > 1.8);
  assert.ok(Math.hypot(moving.p[0], moving.p[2]) >= .22);
});
