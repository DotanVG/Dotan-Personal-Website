import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CABINET_HALF, DUCKS, PROPS } from "../components/room/layout";

test("decorative duck exports rest on their furniture and stay clear of edges and grab targets", async () => {
  assert.ok(!PROPS.some(p => p.id.includes("duck")));
  for (const [model, { support: [x, y, z], yaw, scale }] of Object.entries(DUCKS)) {
    const bytes = readFileSync(new URL(`../public/models/${model}-duck.glb`, import.meta.url));
    const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    assert.equal(animations.length, 0);
    scene.position.set(x, y + 0.0438 * scale, z);
    scene.rotation.y = yaw;
    scene.scale.setScalar(scale);
    const { min, max } = new Box3().setFromObject(scene, true);
    const cabinet = model === "spider";
    assert.ok(Math.abs(min.y - (cabinet ? 1.92 : 0.43)) < 1e-6);
    const halfWidth = cabinet ? CABINET_HALF : 0.37;
    assert.ok(min.x > -halfWidth && max.x < halfWidth);
    assert.ok(min.z > (cabinet ? -0.38 : -0.24) && max.z < (cabinet ? 0.32 : 0.33));
  }
});
