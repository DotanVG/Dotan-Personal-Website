import assert from "node:assert/strict";
import { test } from "node:test";
import { spotlightStep, SPOTLIGHT_SECONDS } from "../components/room/spotlight";

test("spotlight reaches and leaves its target in 150ms", () => {
  const dt = SPOTLIGHT_SECONDS / 4;
  let p = 0;
  for (let i = 0; i < 4; i++) p = spotlightStep(p, true, dt, false);
  assert.equal(p, 1);
  for (let i = 0; i < 4; i++) p = spotlightStep(p, false, dt, false);
  assert.equal(p, 0);
  assert.equal(spotlightStep(0, true, 1, false), 1);
  assert.equal(spotlightStep(1, false, 1, false), 0);
});

test("reduced motion changes immediately", () => {
  assert.equal(spotlightStep(0, true, 0, true), 1);
  assert.equal(spotlightStep(1, false, 0, true), 0);
});
