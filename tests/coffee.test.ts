import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Coffee } from "../components/room/coffee";

test("coffee stays level until the lip, drains once, settles and refills", () => {
  const coffee = new Coffee();
  const surface = new THREE.Mesh(new THREE.CircleGeometry(0.04, 32));
  const mug = new THREE.Group();
  mug.position.y = 1;
  const stream = new THREE.InstancedMesh(new THREE.SphereGeometry(), new THREE.MeshBasicMaterial(), Coffee.limit);
  const step = (angle: number, resetting = false) => {
    mug.rotation.z = angle;
    coffee.update(surface, stream, mug, 1 / 60, resetting);
    assert.ok(stream.count <= Coffee.limit);
  };
  step(0.08);
  assert.equal(stream.count, 0);
  assert.ok(!coffee.spilled);
  const vertices = surface.geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const world = new THREE.Vector3().fromBufferAttribute(vertices, i).applyQuaternion(mug.quaternion);
    assert.ok(Math.abs(world.y - coffee.level * Math.cos(0.08)) < 1e-6);
  }
  step(0.5);
  step(0.5);
  assert.ok(stream.count > 0 && coffee.spilled);
  for (let i = 0; i < 90; i++) step(0.5);
  assert.ok(surface.visible && !stream.visible);
  for (let i = 0; i < 100; i++) {
    step(Math.PI);
    assert.ok(vertices.array.every(Number.isFinite));
  }
  assert.ok(!surface.visible && !stream.visible);
  coffee.reset();
  step(1.2, true);
  step(0);
  assert.ok(surface.visible && !coffee.spilled && !stream.visible);
});
