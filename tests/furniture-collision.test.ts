import { test } from "node:test";
import assert from "node:assert/strict";
import { BOARD_SUPPORT, BOARD_SUPPORT_COLLIDERS, COLLIDERS, DESK_SUPPORT, DESK_SUPPORT_COLLIDERS, LOUNGE, LOUNGE_LEG_COLLIDERS } from "@/components/room/layout";
import { body, overlaps, stepBody, type V3 } from "@/components/room/physics";
import { SURFACES, WHITEBOARD } from "@/components/room/stations";

test("a dragged basketball clears the open desk but cannot pass through either metal upright", () => {
  const y = .11, z = DESK_SUPPORT.z, cx = SURFACES.computer.center[0];
  const gap = body([cx, y, z + .58], y);
  gap.held = true;
  for (let i=0; i<220; i++) stepBody(gap, 1/240, COLLIDERS, [], [cx, y, z]);
  assert.ok(gap.p[2] < z + .035, "the center below the tabletop is open");
  for (const dx of DESK_SUPPORT.offsets) {
    const legX = cx + dx;
    const b = body([cx, y, z], y);
    b.held = true;
    let strikes = 0;
    for (let i=0; i<300; i++) {
      stepBody(b, 1/240, COLLIDERS, [], [legX + Math.sign(dx)*.18, y, z], (surface) => { if (surface === "metal") strikes++; });
    }
    assert.ok((legX - b.p[0]) * Math.sign(dx) >= y + .019, "the ball stays on the near side of the upright");
    assert.ok(strikes > 0, "the physics engine reports contact with metal");
  }
});

test("visible desk feet, whiteboard supports and chair feet are solid without phantom walls overhead", () => {
  assert.equal(DESK_SUPPORT_COLLIDERS.length, 4);
  assert.equal(BOARD_SUPPORT_COLLIDERS.length, 8);
  assert.equal(LOUNGE_LEG_COLLIDERS.length, 4);
  for (const support of [...DESK_SUPPORT_COLLIDERS, ...BOARD_SUPPORT_COLLIDERS, ...LOUNGE_LEG_COLLIDERS]) {
    assert.ok(COLLIDERS.includes(support));
    assert.ok(overlaps(support.c, .03, support), "an actual support blocks a small prop");
  }
  const [wx, wy, wz] = WHITEBOARD.pos;
  const yaw = WHITEBOARD.rotY;
  const [x,y,z] = [BOARD_SUPPORT.x, .45 - wy, .24];
  const empty: V3 = [wx + x * Math.cos(yaw) + z * Math.sin(yaw), wy + y, wz - x * Math.sin(yaw) + z * Math.cos(yaw)];
  assert.ok(!COLLIDERS.some(b=>overlaps(empty,.04,b)), "the stand's foot is not a tall invisible wall");
  const underChair: V3 = [LOUNGE.pos[0], .05, LOUNGE.pos[2]];
  assert.ok(!COLLIDERS.some(b=>overlaps(underChair,.045,b)), "a small prop can travel between the chair legs");
});
