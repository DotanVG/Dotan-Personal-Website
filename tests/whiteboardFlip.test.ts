import assert from "node:assert/strict";
import { test } from "node:test";
import { whiteboardCompanyLabel, whiteboardFace, whiteboardReadableAngle, whiteboardStop } from "../components/room/whiteboardFlip";

test("whiteboard abbreviates only the two requested company labels", () => {
  assert.equal(whiteboardCompanyLabel("Electra Megason, LTD."), "Electra Megason");
  assert.equal(whiteboardCompanyLabel("Kanomi LTD"), "Kanomi");
  assert.equal(whiteboardCompanyLabel("KANOMI, LTD."), "KANOMI");
  assert.equal(whiteboardCompanyLabel("Other LTD"), "Other LTD");
});

test("slow edge pulls always settle upright and flip whichever face started", () => {
  const forward = whiteboardStop(0.20, 0, 0);
  const backward = whiteboardStop(forward - 0.20, forward, 0);
  assert.equal(forward, Math.PI);
  assert.equal(backward, 0);
  assert.equal(whiteboardFace(forward), "back");
  assert.equal(whiteboardFace(backward), "front");
  assert.ok(Math.abs(whiteboardReadableAngle(forward)) < 1e-9);
});

test("a fast flick can do multiple turns, but the nearest stop is still upright", () => {
  const spin = whiteboardStop(1.7, 0, 40);
  const reverse = whiteboardStop(-1.7, 0, -40);
  assert.ok(spin > Math.PI * 4);
  assert.equal(reverse, -spin);
  assert.ok(Math.abs(whiteboardReadableAngle(spin)) < 1e-9);
  assert.ok(Math.abs(whiteboardReadableAngle(reverse)) < 1e-9);
});
