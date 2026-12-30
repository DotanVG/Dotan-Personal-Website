import { events } from "@react-three/fiber";
import * as THREE from "three";
import { PROPS } from "./layout";

const RADIUS = PROPS.find((prop) => prop.kind === "ball")!.r;

// A second chance for a missed primary press, not a new collider or drag path.
export const basketballPickupEvents: typeof events = (store) => {
  const manager = events(store);
  let padding = 0;
  const center = new THREE.Vector3(), projected = new THREE.Vector3();
  const edge = new THREE.Vector3(), right = new THREE.Vector3(), normal = new THREE.Vector3();
  const point = new THREE.Vector3(), plane = new THREE.Plane();
  const centerRay = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const blockers: THREE.Intersection[] = [];

  function obstructed(ray: THREE.Raycaster, scene: THREE.Scene, ball: THREE.Object3D, distance: number) {
    blockers.length = 0;
    ray.intersectObject(scene, true, blockers);
    return blockers.some((hit) => {
      if (hit.distance >= distance - 0.001) return false;
      for (let node: THREE.Object3D | null = hit.object; node; node = node.parent) {
        if (node === ball || !node.visible) return false;
      }
      return true;
    });
  }

  return {
    ...manager,
    compute(event, state, previous) {
      manager.compute?.(event, state, previous);
      const press = event as PointerEvent;
      padding = press.type === "pointerdown" && (press.pointerType === "mouse" ? press.button === 0 : press.isPrimary)
        ? (press.pointerType === "touch" ? 12 : 7) : 0;
    },
    filter(hits, state) {
      if (!padding || hits.length) return hits;
      const { scene, camera, raycaster, pointer, size } = state;
      const ball = scene.getObjectByName("ball");
      if (!ball?.visible || !size.width || !size.height) return hits;
      ball.getWorldPosition(center);
      projected.copy(center).project(camera);
      if (Math.abs(projected.x) >= 1 || Math.abs(projected.y) >= 1 || Math.abs(projected.z) >= 1) return hits;
      right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      edge.copy(center).addScaledVector(right, RADIUS).project(camera);
      const radius = Math.abs(edge.x - projected.x) * size.width / 2;
      if (Math.hypot((projected.x - pointer.x) * size.width / 2, (projected.y - pointer.y) * size.height / 2) > radius + padding) return hits;
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(normal), center);
      if (!raycaster.ray.intersectPlane(plane, point)) return hits;
      centerRay.layers.mask = raycaster.layers.mask;
      centerRay.setFromCamera(ndc.set(projected.x, projected.y), camera);
      if (obstructed(centerRay, scene, ball, centerRay.ray.origin.distanceTo(center))) return hits;
      const distance = raycaster.ray.origin.distanceTo(point);
      if (obstructed(raycaster, scene, ball, distance)) return hits;
      return [{ object: ball, point: point.clone(), distance }];
    },
  };
};