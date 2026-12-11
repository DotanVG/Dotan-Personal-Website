import { test } from "node:test";
import assert from "node:assert/strict";
import { LAVA_MAX_Y, LAVA_MIN_Y, lavaWax, stepWax } from "@/components/room/lava";

test("each wax blob continuously rises and falls, without escaping the tapered glass", () => {
  for (const wax of lavaWax()) {
    let rising = false, falling = false;
    let lowest = Infinity, highest = -Infinity;
    for (let i = 0; i < 3000; i++) {
      stepWax(wax, 1 / 60);
      rising ||= wax.velocity > 0.005;
      falling ||= wax.velocity < -0.005;
      lowest = Math.min(lowest, wax.y);
      highest = Math.max(highest, wax.y);
      assert.ok(wax.y >= LAVA_MIN_Y && wax.y <= LAVA_MAX_Y);
      assert.ok(Math.hypot(wax.x, wax.z) + wax.radius <= 0.031);
      assert.ok(wax.heat >= 0 && wax.heat <= 1);
    }
    assert.ok(rising && falling && highest - lowest > 0.06);
  }
});