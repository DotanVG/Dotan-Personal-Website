import assert from "node:assert/strict";
import { test } from "node:test";
import { WHEEL_BURST_MS, WHEEL_MIN, wheelPx, wheelStep, type WheelSum } from "../components/room/wheel";

const feed = (events: [px: number, at: number][]) => events.reduce<WheelSum>((acc, [px, at]) => wheelStep(acc, px, at), { sum: 0, at: -Infinity });

test("a lone tiny delta stays below the threshold", () => {
  assert.ok(Math.abs(feed([[3, 1000]]).sum) < WHEEL_MIN);
  assert.ok(Math.abs(feed([[-WHEEL_MIN + 1, 1000]]).sum) < WHEEL_MIN);
});

test("a mouse notch or a trackpad flick passes at once", () => {
  assert.ok(feed([[100, 1000]]).sum >= WHEEL_MIN);
  assert.ok(feed([[-53, 1000]]).sum <= -WHEEL_MIN);
});

test("small deltas in one burst add up to a deliberate scroll", () => {
  const acc = feed([[4, 1000], [6, 1016], [8, 1032], [10, 1048]]);
  assert.equal(acc.sum, 28);
  assert.ok(acc.sum >= WHEEL_MIN);
});

test("a pause or a reversal starts the sum again", () => {
  assert.equal(feed([[15, 1000], [15, 1000 + WHEEL_BURST_MS + 1]]).sum, 15);
  assert.equal(feed([[15, 1000], [-5, 1016]]).sum, -5);
});

test("line and page wheel modes are scaled to pixels", () => {
  assert.equal(wheelPx(3, 0, 800), 3);
  assert.equal(wheelPx(3, 1, 800), 48);
  assert.equal(wheelPx(1, 2, 800), 800);
  assert.ok(wheelPx(3, 1, 800) >= WHEEL_MIN, "a Firefox line-mode notch still passes");
});
