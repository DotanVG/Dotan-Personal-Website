import { test } from "node:test";
import assert from "node:assert/strict";
import { COURT, newPong, stepPong } from "../components/room/pong";

test("Pong clamps large ticks and touch target inside the court", () => {
  const p = newPong();
  stepPong(p, 1, 1, -100);
  assert.equal(p.player, COURT.paddle / 2);
  assert.ok(p.x < 185);
});

test("Pong can return a hit, and a missed return awards exactly one point", () => {
  const p = { ...newPong(), x: 23, y: 108, vx: -132, vy: 0 };
  assert.equal(stepPong(p, 0.03, 0, null), false);
  assert.ok(p.vx > 0);
  Object.assign(p, { x: -3, y: 4, vx: -132, vy: 0 });
  assert.equal(stepPong(p, 0.02, 0, null), true);
  assert.deepEqual(p.scores, [0, 1]);
  assert.equal(p.x, COURT.width / 2);
  assert.equal(stepPong(p, 0.02, 0, null), false);
  assert.deepEqual(p.scores, [0, 1]);
});
