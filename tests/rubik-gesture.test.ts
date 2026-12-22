import assert from "node:assert/strict";
import { test } from "node:test";
import { addCirclePoint, circleGesture, circleSpinVelocity, stepCircleSpin, undoRubikMove, type CirclePoint } from "../components/room/rubikGesture";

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


test("curved swipe speed is signed, capped and higher for faster input", () => {
  const cw=ring(40).slice(0,5);
  const ccw=ring(40,1,false).slice(0,5);
  const slow=circleSpinVelocity(cw,80);
  const fast=circleSpinVelocity(cw,15);
  assert.ok(slow>0&&fast>slow&&fast<=15);
  assert.ok(circleSpinVelocity(ccw,15)<0);
  assert.equal(circleSpinVelocity([[0,0],[10,0],[20,0],[30,0]],15),0);
  assert.ok(circleSpinVelocity(cw,200)>0);
  assert.equal(circleSpinVelocity(cw,801),0);
});
test("held spin accelerates, released spin decays, and reduced target stays bounded", () => {
  let v=0;
  for(let i=0;i<30;i++)v=stepCircleSpin(v,9,true,false,1/60);
  assert.ok(v>8&&v<=9);
  const released=stepCircleSpin(v,0,false,false,0.05);
  assert.ok(released>0&&released<v);
  for(let i=0;i<300;i++)v=stepCircleSpin(v,0,false,false,1/60);
  assert.equal(v,0);
  assert.ok(stepCircleSpin(14,100,true,true,1)<=15);
});
