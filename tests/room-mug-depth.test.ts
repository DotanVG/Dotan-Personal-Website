import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { MUG_BODY, MUG_LINER } from "../components/room/layout";

test("liner covers the entire inside and meets the floor around its circumference", () => {
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(MUG_LINER.top, MUG_LINER.bottom, MUG_LINER.height, 32, 1, true), new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
  wall.position.y = MUG_LINER.centerY;
  wall.updateMatrixWorld();
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.004, 24), new THREE.MeshBasicMaterial());
  floor.position.y = -0.048;
  floor.updateMatrixWorld();
  let wallHits = 0, floorHits = 0;
  for (let i = 0; i < 32; i++) {
    const a = (i + 0.37) * 2 * Math.PI / 32;
    const direction = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    for (const y of [-0.044, -0.02, 0.02]) {
      wallHits += new THREE.Raycaster(new THREE.Vector3(0, y, 0), direction).intersectObject(wall).length > 0 ? 1 : 0;
    }
    const origin = direction.clone().multiplyScalar(0.037).setY(0);
    floorHits += new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(floor).length > 0 ? 1 : 0;
  }
  assert.equal(wallHits, 96, "96 wall rays at three heights");
  assert.equal(floorHits, 32, "32 floor rays near the wall");
  assert.ok(MUG_LINER.centerY - MUG_LINER.height / 2 <= -0.046 + 1e-9, "liner reaches the floor surface");
  assert.ok(MUG_LINER.bottom <= 0.038 * Math.cos(Math.PI / 24), "liner fits inside the floor polygon without a seam");
  assert.ok(MUG_LINER.top < MUG_BODY.top, "liner remains inside the rim");
  assert.equal(new THREE.Raycaster(new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0, -1, 0)).intersectObject(wall).length, 0, "liner leaves the mouth open");
});
