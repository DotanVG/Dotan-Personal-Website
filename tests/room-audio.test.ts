import { test } from "node:test";
import assert from "node:assert/strict";
import { impactCue, renderCue } from "@/components/room/audioManager";
import { COLLIDERS } from "@/components/room/layout";
import { body, ROOM, stepBody, type ContactSurface, type V3 } from "@/components/room/physics";

test("physics emits named hard impacts before bounce and ignores resting contact", () => {
  const cases: [V3, V3, ContactSurface][] = [
    [[0, 0.12, 0], [0, -4, 0], "floor"],
    [[0, ROOM.maxY - 0.12, 0], [0, 4, 0], "ceiling"],
    [[ROOM.maxX - 0.12, 1, 0], [4, 0, 0], "wall"],
    [[1.05, 0.8925, -2.4], [0, -4, 0], "table"],
  ];
  for (const [p, v, want] of cases) {
    const b = body(p, 0.1);
    b.asleep = false;
    b.grounded = false;
    b.v = v;
    const hits: [ContactSurface, number][] = [];
    stepBody(b, 1 / 60, COLLIDERS, [], undefined, (surface, speed) => hits.push([surface, speed]));
    assert.equal(hits[0]?.[0], want);
    assert.ok(hits[0]?.[1] > 3.7);
  }
  const b = body([0, 0.1, 0], 0.1);
  b.asleep = false;
  for (let i = 0; i < 60; i++) stepBody(b, 1 / 120, [], [], undefined, () => assert.fail("resting contact made a sound"));
  assert.ok(b.asleep);
  assert.ok(COLLIDERS.some(box => box.surface === "arcade"));
  assert.ok(COLLIDERS.some(box => box.surface === "board"));
});

test("sample variants and materials differ; snap is a short crack and shatter has a longer tail", () => {
  const snap = renderCue("snap", 0, 22050);
  const shatter = renderCue("shatter", 0, 22050);
  assert.ok(shatter.length > snap.length * 2);
  assert.notDeepEqual(snap, renderCue("snap", 1, 22050));
  assert.notDeepEqual(renderCue("board", 0, 22050), renderCue("arcade", 0, 22050));
  assert.ok(snap.some(sample => Math.abs(sample) > 0.1));
  assert.ok(shatter.some(sample => Math.abs(sample) > 0.1));
  assert.ok(shatter.every(sample => Number.isFinite(sample) && Math.abs(sample) < 1));
  assert.equal(impactCue("floor", "ball", 0.1), null);
  assert.equal(impactCue("floor", "ball", 2)?.rubber, true);
  assert.ok(impactCue("floor", "ball", 5)!.strength > impactCue("floor", "ball", 2)!.strength);
});
