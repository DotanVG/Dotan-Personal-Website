import { test } from "node:test";
import assert from "node:assert/strict";
import { BOARD_SUPPORT, BOARD_SUPPORT_COLLIDERS, COLLIDERS, DESK_SUPPORT, DESK_SUPPORT_COLLIDERS, DESK_DETAIL_COLLIDERS, MUG_BODY, MUG_COASTER, MUG_HANDLE, PROPS, LOUNGE, LOUNGE_LEG_COLLIDERS } from "@/components/room/layout";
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

test("small loose objects land on the keyboard and mouse instead of sinking through them", () => {
  for (const part of DESK_DETAIL_COLLIDERS.slice(-2)) {
    const [x, y, z] = part.c, radius = .03;
    const object = body([x, y + .17, z], radius);
    const withoutPart = body([x, y + .17, z], radius);
    const old = COLLIDERS.filter(b => b !== part);
    object.asleep = withoutPart.asleep = false;
    for (let i = 0; i < 600; i++) {
      stepBody(object, 1/240, COLLIDERS, []);
      stepBody(withoutPart, 1/240, old, []);
    }
    assert.ok(object.p[1] - radius >= y + part.h[1] - .001, 'rests on the rendered surface');
    assert.ok(overlaps(withoutPart.p, radius, part), 'prior desk-only floor visibly intersects the accessory');
  }
});

test("the mug sits on its vinyl at viewer-left and both handle ends meet the ceramic", () => {
  const mug = PROPS.find((item) => item.id === "mug")!;
  const [x, y, z] = mug.home;
  const [cx, cy, cz] = MUG_COASTER.position;
  assert.deepEqual([x, z], [cx, cz]);
  assert.ok(x + MUG_COASTER.radius < SURFACES.computer.center[0] - SURFACES.computer.w / 2);
  assert.ok(Math.abs(y - mug.r - cy - MUG_COASTER.height) < 1e-6);
  assert.ok(MUG_COASTER.radius >= MUG_BODY.top + 0.015);
  assert.ok(!DESK_DETAIL_COLLIDERS.some((part) => overlaps(mug.home, mug.r, part)));
  for (const angle of [-MUG_HANDLE.halfSweep, MUG_HANDLE.halfSweep]) {
    const endX = MUG_HANDLE.center[0] + MUG_HANDLE.radius * Math.cos(angle);
    const endY = MUG_HANDLE.center[1] + MUG_HANDLE.radius * Math.sin(angle);
    const ceramicX = MUG_BODY.bottom + (MUG_BODY.top - MUG_BODY.bottom) * (0.5 + endY / MUG_BODY.height);
    assert.ok(Math.abs(endY) + MUG_HANDLE.tube < MUG_BODY.height / 2);
    assert.ok(Math.abs(endX - ceramicX) < MUG_HANDLE.tube, "the tube intersects the side wall");
  }
});
