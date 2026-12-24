import { test } from "node:test";
import assert from "node:assert/strict";
import { HOOP, collideRim, trackHoopPass } from "../components/room/basketballHoopPhysics";
import { body, type V3 } from "../components/room/physics";

const p = (x = 0, y = 0, z = 0): V3 => [HOOP.center[0] + x, HOOP.center[1] + y, HOOP.center[2] + z];
const ballRadius = 0.11;
const pass = (mark: { entered: boolean }, a: V3, b: V3, held = false, rimHit = false) =>
  trackHoopPass(mark, a, b, ballRadius, held, rimHit);

test("the entire ball has to travel down through the rim, and counts only once", () => {
  const shot = { entered: false };
  assert.equal(pass(shot, p(0, .16), p(0, .04)), false);
  assert.equal(shot.entered, true);
  assert.equal(pass(shot, p(0, .04), p(0, 0)), false);
  assert.equal(pass(shot, p(0, 0), p(0, -.15)), true);
  assert.equal(pass(shot, p(0, -.15), p(0, -.32)), false);
  assert.equal(pass(shot, p(0, -.32), p(0, .32)), false);
  assert.equal(pass(shot, p(0, .16), p(0, -.16)), true, "swept high-speed pass");
});

test("misses, grazes, held ball and mid-rim starts never score", () => {
  const shot = { entered: false };
  assert.equal(pass(shot, p(.18, .2), p(.18, -.2)), false);
  assert.equal(pass(shot, p(0, -.02), p(0, -.2)), false);
  assert.equal(pass(shot, p(0, .2), p(0, -.2), true), false);
  assert.equal(pass(shot, p(0, .2), p(0, -.2), false, true), false);
  pass(shot, p(0, .2), p(0, .05));
  assert.equal(pass(shot, p(0, .05), p(.14, .04)), false, "side exit invalidates attempt");
  assert.equal(pass(shot, p(.14, .04), p(0, -.2)), false);
});

test("rim catches a grazing ball without blocking centered shots", () => {
  const grazing = body(p(HOOP.rim, .06), ballRadius, "basketball");
  grazing.v[1] = -2;
  assert.equal(collideRim(grazing), true);
  assert.ok(grazing.p[1] > HOOP.center[1] + .1 && grazing.v[1] > 0);
  const centered = body(p(), ballRadius, "basketball");
  assert.equal(collideRim(centered), false);
});
