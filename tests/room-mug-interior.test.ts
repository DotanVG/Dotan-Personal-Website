import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MUG_BODY, MUG_LINER } from "../components/room/layout";

test("the mug has an opaque inner wall for oblique views without capping its mouth", () => {
  const source = readFileSync(new URL("../components/room/Interactive.tsx", import.meta.url), "utf8");
  assert.match(source, /ceramicInside: new THREE\.MeshStandardMaterial\(\{ color: "#e9e3d8", roughness: 0\.45, side: THREE\.BackSide \}\)/);
  assert.match(source, /name="mug-ceramic-liner" position-y=\{MUG_LINER\.centerY\} material=\{m\.ceramicInside\} raycast=\{\(\) => null\}>\s*<cylinderGeometry args=\{\[MUG_LINER\.top, MUG_LINER\.bottom, MUG_LINER\.height, 32, 1, true\]\}/);
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(MUG_BODY.top, MUG_BODY.bottom, MUG_BODY.height, 32, 1, true), new THREE.MeshStandardMaterial());
  const liner = new THREE.Mesh(new THREE.CylinderGeometry(MUG_LINER.top, MUG_LINER.bottom, MUG_LINER.height, 32, 1, true), new THREE.MeshStandardMaterial({ side: THREE.BackSide }));
  liner.position.y = MUG_LINER.centerY;
  liner.updateMatrixWorld();
  const eye = new THREE.Vector3(-0.10, 0.14, 0);
  const target = new THREE.Vector3(0.040, 0.042, 0);
  const lookInside = new THREE.Raycaster(eye, target.sub(eye).normalize(), 0, 0.21);
  assert.equal(lookInside.intersectObject(shell).length, 0, "outer wall alone disappears from inside");
  const hit = lookInside.intersectObject(liner)[0];
  assert.ok(hit && hit.point.y > 0.032 && hit.point.y < 0.05, "far liner blocks the room above the coffee");
  const lookDown = new THREE.Raycaster(new THREE.Vector3(0, 0.10, 0), new THREE.Vector3(0, -1, 0));
  assert.equal(lookDown.intersectObject(liner).length, 0, "mouth remains open to the existing coffee");
});
