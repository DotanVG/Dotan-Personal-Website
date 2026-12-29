import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import type { RootState } from "@react-three/fiber";
import { basketballPickupEvents } from "../components/room/basketballPickupEvents";

test("basketball fallback follows the rendered ball without taking direct or occluded hits", () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1.6, 0.05, 40);
  const ball = new THREE.Group();
  ball.name = "ball";
  ball.position.z = -3;
  ball.add(new THREE.Mesh(new THREE.SphereGeometry(0.11), new THREE.MeshBasicMaterial()));
  scene.add(ball);
  const state = { scene, camera, pointer: new THREE.Vector2(), raycaster: new THREE.Raycaster(), size: { width: 800, height: 500 } } as RootState;
  const manager = basketballPickupEvents({} as Parameters<typeof basketballPickupEvents>[0]);
  const projected = () => ball.position.clone().project(camera);
  const press = (x: number, pointerType = "mouse", type = "pointerdown", isPrimary = true) => {
    scene.updateMatrixWorld(true);
    manager.compute!({ offsetX: x, offsetY: 250, type, pointerType, button: 0, isPrimary } as PointerEvent, state);
    const hits = state.raycaster.intersectObject(ball, true);
    return manager.filter!(hits, state);
  };
  const x = (1 + projected().x) * 400;
  assert.equal(press(x + 27)[0]?.object, ball, "mouse near miss");
  assert.deepEqual(press(x + 31), [], "mouse radius bounded");
  assert.equal(press(x + 31, "touch")[0]?.object, ball, "touch gets a slightly larger target");
  assert.deepEqual(press(x + 27, "touch", "pointerdown", false), [], "secondary touch is ignored");
  assert.deepEqual(press(x + 27, "mouse", "pointermove"), [], "hover does not change");

  ball.position.x = 0.45;
  const movedX = (1 + projected().x) * 400;
  assert.deepEqual(press(x + 27, "touch"), [], "not a hit at the old location");
  assert.equal(press(movedX + 27)[0]?.object, ball, "hit at the new location");
  const rival = new THREE.Mesh(new THREE.SphereGeometry(0.04), new THREE.MeshBasicMaterial());
  rival.position.set(0.39, 0, -2);
  scene.add(rival);
  scene.updateMatrixWorld(true);
  const direct = state.raycaster.intersectObject(rival);
  assert.equal(direct[0]?.object, rival, "the current press really intersects the rival");
  assert.equal(manager.filter!(direct, state), direct);
  scene.remove(rival);

  const wall = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.1), new THREE.MeshBasicMaterial());
  wall.position.z = -2;
  scene.add(wall);
  assert.deepEqual(press(movedX + 27), [], "wall in front blocks fallback");
  wall.visible = false;
  assert.equal(press(movedX + 27)[0]?.object, ball, "hidden wall does not block fallback");
});