import { test } from "node:test";
import assert from "node:assert/strict";
import { movePicker, stickDirection } from "@/components/room/arcadePicker";

test("the cabinet reuses the picker's two-column movement and wraps at the ends", () => {
  assert.equal(movePicker(0, "ArrowLeft", 4), 3);
  assert.equal(movePicker(3, "ArrowRight", 4), 0);
  assert.equal(movePicker(1, "ArrowDown", 4), 3);
  assert.equal(movePicker(3, "ArrowUp", 4), 1);
});

test("the joystick recognizes four directions and ignores small movements near its center", () => {
  assert.equal(stickDirection(8, 5, null), null);
  assert.equal(stickDirection(22, 1, null), "ArrowRight");
  assert.equal(stickDirection(10, 2, "ArrowRight"), "ArrowRight");
  assert.equal(stickDirection(5, 0, "ArrowRight"), null);
  assert.equal(stickDirection(-24, 10, null), "ArrowLeft");
  assert.equal(stickDirection(-6, -21, null), "ArrowUp");
  assert.equal(stickDirection(8, 24, null), "ArrowDown");
});
