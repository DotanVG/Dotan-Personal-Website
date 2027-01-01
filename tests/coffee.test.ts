import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Coffee } from "../components/room/coffee";
import { PROPS } from "../components/room/layout";

function fixture() {
  const c = new Coffee();
  const initial = c.retainedVolume;
  const surface = new THREE.Mesh(new THREE.RingGeometry(0, 0.04, 32, 3));
  const mug = new THREE.Group();
  mug.position.set(...PROPS.find(p => p.kind === "mug")!.home);
  const stream = new THREE.InstancedMesh(new THREE.CylinderGeometry(), new THREE.MeshBasicMaterial(), Coffee.limit);
  const splash = new THREE.InstancedMesh(new THREE.SphereGeometry(), stream.material, Coffee.dropLimit);
  function step(n = 1, seconds = 1 / 120, resetting = false) {
    for (let i = 0; i < n; i++) {
      c.update(surface, stream, mug, seconds, resetting, splash);
      assert.ok(c.depths.every(h => Number.isFinite(h) && h >= -1e-12));
      assert.ok(Math.abs(c.retainedVolume + c.spilledVolume - initial) < 1e-12);
      assert.ok(stream.count <= Coffee.limit && splash.count <= Coffee.dropLimit);
      assert.ok(c.detachedVolume >= 0 && c.detachedVolume <= c.spilledVolume * 0.12 + 1e-14);
    }
  }
  step();
  return { c, step, surface, stream, splash, mug, initial };
}

test("standing and gentle tilt have no leak, settled surface is horizontal in world space", () => {
  const { step, c, mug, surface, stream, splash } = fixture();
  step(400);
  mug.rotation.z = 0.06;
  step(400);
  assert.equal(c.spilledVolume, 0);
  assert.equal(stream.count, 0);
  assert.equal(splash.count, 0);
  const heights = Array.from({ length: 32 }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(surface.geometry.attributes.position, 99 + i).applyQuaternion(mug.quaternion).y);
  assert.ok(Math.max(...heights) - Math.min(...heights) < 0.0003);
});

test("horizontal acceleration and stopping excite a decaying wave with zero rotation", () => {
  const { step, c, mug } = fixture();
  const x = mug.position.x;
  for (let i = 1; i <= 6; i++) {
    mug.position.x = x + 0.009 * (i / 6) ** 2;
    step();
  }
  assert.ok(c.depths[25] - c.depths[17] > 0.006);
  const left = c.depths[25];
  step(12);
  assert.ok(c.depths[25] < left);
  step(300);
  assert.ok(Math.abs(c.depths[25] - c.depths[17]) < 1e-6);
  assert.equal(mug.rotation.z, 0);
  assert.equal(c.spilledVolume, 0);
});

test("sustained tilt pours over the low side, hits the desk and stops at equilibrium", () => {
  const { step, c, mug, stream, initial } = fixture();
  mug.rotation.z = 0.6;
  step(24);
  assert.ok(stream.count > 4 && c.spilledVolume > 0);
  const matrix = new THREE.Matrix4();
  stream.getMatrixAt(0, matrix);
  assert.ok(matrix.elements[12] < mug.position.x);
  step(60);
  assert.ok(c.impacts > 0);
  step(1900);
  const retained = c.retainedVolume;
  assert.ok(retained > initial * 0.7 && retained < initial * 0.8);
  step(300);
  assert.equal(c.retainedVolume, retained);
  assert.equal(stream.count, 0);
});

test("inversion empties the mug and reset clears an active stream and input history", () => {
  const { c, step, mug, stream, splash, surface, initial } = fixture();
  mug.rotation.z = Math.PI;
  step(300, 1 / 60);
  assert.ok(!surface.visible && !stream.visible && !splash.visible);
  c.reset();
  step(1, 0.05, true);
  step(4, 0.05);
  assert.ok(stream.visible);
  c.reset();
  mug.position.x += 1;
  mug.rotation.z = 0;
  step(1, 0.05, true);
  step(120);
  assert.ok(surface.visible && !stream.visible);
  assert.equal(c.retainedVolume, initial);
  assert.equal(c.spilledVolume, 0);
});

test("fixed substeps conserve volume through a pour, stop and recovery at 30 and 60 Hz", () => {
  for (const hz of [30, 60]) {
    const { c, mug, step, stream } = fixture();
    let previous = c.retainedVolume;
    for (let frame = 1; frame <= 4 * hz; frame++) {
      mug.rotation.x = 0.75 * Math.sin(Math.PI * Math.min(1, frame / hz));
      step(1, 1 / hz);
      assert.ok(c.retainedVolume <= previous + 1e-14);
      previous = c.retainedVolume;
    }
    assert.ok(c.spilledVolume > 0 && c.retainedVolume > 0);
    assert.equal(stream.count, 0);
    const spilled = c.spilledVolume;
    step(300, 1 / hz);
    assert.equal(c.spilledVolume, spilled);
  }
});

test("one repeatable pour feeds both a connected stream and bouncing drops from the same loss", () => {
  const { c, mug, step, surface, stream, splash, initial } = fixture();
  const x = mug.position.x;
  const pose = new THREE.Matrix4();
  for (let run = 0; run < 2; run++) {
    for (let i = 1; i <= 6; i++) {
      mug.position.x = x + 0.009 * (i / 6) ** 2;
      step();
    }
    step(12);
    assert.equal(c.spilledVolume, 0);
    assert.equal(splash.count, 0);
    for (let i = 1; i <= 42; i++) {
      mug.rotation.z = 0.84 * i / 42;
      step();
    }
    step(20);
    // Same 0.675 s sample as the matched room captures. Detachment cannot
    // change the pre-splash solver's measured retained + discharged volume.
    assert.ok(Math.abs(c.spilledVolume * 1e6 - 62.434868) < 0.001);
    assert.ok(c.detachedVolume > 0 && c.rebounds > 0);
    assert.ok(surface.visible && stream.count > 10 && splash.count >= 3);
    const points = Array.from({ length: splash.count }, (_, i) => {
      splash.getMatrixAt(i, pose);
      return new THREE.Vector3().setFromMatrixPosition(pose);
    });
    assert.ok(points.some(p => p.distanceTo(points[0]) > 0.01));
    step(24);
    assert.ok(stream.visible && splash.visible);
    c.reset();
    mug.position.x = x;
    mug.rotation.z = 0;
    step(1, 1 / 120, true);
    assert.equal(c.retainedVolume, initial);
    assert.equal(c.detachedVolume, 0);
    assert.equal(c.rebounds, 0);
    assert.ok(!stream.visible && !splash.visible);
  }
});

test("a sharp change in rim velocity separates a drop before the stream lands", () => {
  const { c, mug, step, stream, splash } = fixture();
  mug.position.y = 1.45;
  step(1, 1 / 120, true);
  for (let i = 1; i <= 20; i++) {
    mug.rotation.z = 0.7 * i / 20;
    step();
  }
  assert.ok(stream.visible && !splash.visible);
  mug.position.x += 0.008;
  step();
  assert.equal(c.impacts, 0);
  assert.ok(stream.visible && splash.visible && c.detachedVolume > 0);
  mug.rotation.z = 0;
  step(240);
  assert.ok(!stream.visible && !splash.visible);
});
