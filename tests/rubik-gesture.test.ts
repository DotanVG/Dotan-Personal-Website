import assert from "node:assert/strict";
import { test } from "node:test";
import { addCirclePoint, circleGesture, undoRubikMove, type CirclePoint } from "../components/room/rubikGesture";

const ring = (steps: number, turns = 1, clockwise = true, rx = 50, ry = 50): CirclePoint[] => Array.from({length:steps+1}, (_,i) => {
  const angle = i / steps * Math.PI * 2 * turns * (clockwise ? 1 : -1);
  return [100+rx*Math.cos(angle), 130+ry*Math.sin(angle)];
});
test("full pickup circles in either direction, even mildly oval, activate gesture", () => {
  assert.equal(circleGesture(ring(24)), true);
  assert.equal(circleGesture(ring(30, 1, false, 60, 40)), true);
});
test("ordinary straight drags, taps, tiny loops, half turns and reversals do not activate", () => {
  assert.equal(circleGesture(Array.from({length:30}, (_,i)=>[i*5,i*5] as const)),false);
  assert.equal(circleGesture(ring(24,0.5)),false);
  assert.equal(circleGesture(ring(24,1,true,8,8)),false);
  assert.equal(circleGesture([...ring(14,.5), ...ring(14,.5).reverse()]),false);
  assert.equal(circleGesture([[0,0],[2,2]]),false);
});
test("samples remain bounded and sparse; inverse move preserves slice", () => {
  const samples: CirclePoint[] = [];
  for(let i=0;i<1000;i++) addCirclePoint(samples,[i,0]);
  assert.ok(samples.length<=100);
  assert.deepEqual(undoRubikMove({axis:"z",layer:0,direction:1}),{axis:"z",layer:0,direction:-1});
});
