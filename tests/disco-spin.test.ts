import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_DISCO_SPIN, newDiscoSpin, releaseDiscoSpin, stepDiscoSpin } from "../components/room/discoSpin";

test("flick speed follows the gesture, is capped and damps back to idle", () => {
  const slow = newDiscoSpin(), fast = newDiscoSpin();
  releaseDiscoSpin(slow, 0.065, 100, 2);
  releaseDiscoSpin(fast, 1, 100, 2);
  assert.ok(fast.velocity > slow.velocity && slow.velocity > BASE_DISCO_SPIN);
  assert.equal(slow.velocity, 0.65, "a gentle flick keeps its measured speed");
  assert.equal(fast.velocity, 3, "a strong flick reaches the higher, finite cap");
  const initial = fast.velocity;
  stepDiscoSpin(fast, 0.4);
  assert.ok(fast.velocity < initial && fast.velocity > BASE_DISCO_SPIN);
  assert.ok(fast.angle > BASE_DISCO_SPIN * 0.4);
  stepDiscoSpin(fast, 8);
  assert.ok(Math.abs(fast.velocity - BASE_DISCO_SPIN) < 0.001);
});

test("reverse flick settles and stale movement does not impart momentum", () => {
  const reverse = newDiscoSpin();
  releaseDiscoSpin(reverse, -2, 100, 2);
  assert.equal(reverse.velocity, -3);
  stepDiscoSpin(reverse, 0.3);
  assert.ok(reverse.angle < 0);
  stepDiscoSpin(reverse, 8);
  assert.ok(Math.abs(reverse.velocity - BASE_DISCO_SPIN) < 0.001);
  releaseDiscoSpin(reverse, 2, 100, 250);
  assert.equal(reverse.velocity, BASE_DISCO_SPIN);
});

test("angular integration is independent of render rate", () => {
  const steps = newDiscoSpin(), single = newDiscoSpin();
  releaseDiscoSpin(steps, 1, 100, 0);
  releaseDiscoSpin(single, 1, 100, 0);
  stepDiscoSpin(single, 1);
  for (let i = 0; i < 60; i++) stepDiscoSpin(steps, 1 / 60);
  assert.ok(Math.abs(steps.angle - single.angle) < 1e-9);
  assert.ok(Math.abs(steps.velocity - single.velocity) < 1e-9);
});
