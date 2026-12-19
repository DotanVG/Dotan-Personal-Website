import { useLayoutEffect, useMemo, type RefObject } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Surface } from "./stations";

type Pixel = readonly [number, number];
type Quad = readonly [Pixel, Pixel, Pixel, Pixel];

export function rectQuad({ left, top, width, height }: { left: number; top: number; width: number; height: number }): Quad {
  return [[left, top], [left + width, top], [left + width, top + height], [left, top + height]];
}

export function transformedQuad(transform: string, width: number, height: number): Quad {
  const matrix = new DOMMatrix(transform);
  const map = (x: number, y: number): Pixel => {
    const p = matrix.transformPoint(new DOMPoint(x, y));
    return [p.x / p.w, p.y / p.w];
  };
  return [map(0, 0), map(width, 0), map(width, height), map(0, height)];
}

/** Punch out only pixels at the screen plane not already occupied by nearer world geometry. */
export function ScreenAperture({ mesh }: { mesh: RefObject<THREE.Mesh | null> }) {
  const vertices = useMemo(() => new Float32Array(12), []);
  const indices = useMemo(() => new Uint16Array([0, 3, 1, 1, 3, 2]), []);
  return (
    <mesh ref={mesh} visible={false} frustumCulled={false} renderOrder={-1} raycast={() => undefined}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[vertices, 3]} />
        <bufferAttribute attach="index" args={[indices, 1]} />
      </bufferGeometry>
      <meshBasicMaterial transparent color="black" opacity={0} blending={THREE.NoBlending} toneMapped={false} />
    </mesh>
  );
}

const normal = new THREE.Vector3();
const planeCenter = new THREE.Vector3();
const viewRay = new THREE.Vector3();

export function alignScreenAperture(mesh: THREE.Mesh | null, camera: THREE.Camera, size: { width: number; height: number }, surface: Surface, quad: Quad, offset = 0.001) {
  if (!mesh) return;
  mesh.visible = false;
  if (!size.width || !size.height) return;
  normal.set(...surface.normal);
  planeCenter.set(...surface.center).addScaledVector(normal, offset);
  const distance = planeCenter.sub(camera.position).dot(normal);
  // The plane, not panel dimensions, determines what is in front of the screen.
  if (distance >= 0) return;
  const attribute = mesh.geometry.getAttribute("position");
  for (let i = 0; i < 4; i++) {
    const [x, y] = quad[i];
    if (!Number.isFinite(x + y)) return;
    viewRay.set(x * 2 / size.width - 1, 1 - y * 2 / size.height, 0.5).unproject(camera).sub(camera.position);
    const t = distance / viewRay.dot(normal);
    if (!Number.isFinite(t) || t <= 0) return;
    viewRay.multiplyScalar(t).add(camera.position);
    attribute.setXYZ(i, viewRay.x, viewRay.y, viewRay.z);
  }
  attribute.needsUpdate = true;
  mesh.visible = true;
}

/** Render over the native iframe, but keep the same full-area Three pointer surface behind it. */
export function ScreenDepthInput({ active, input }: { active: boolean; input: RefObject<HTMLDivElement | null> }) {
  const get = useThree((s) => s.get);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const events = get().events;
    if (!active || !input.current || !events.connect) return;
    const original = events.connected;
    events.connect(input.current);
    invalidate();
    return () => {
      if (original instanceof HTMLElement) events.connect?.(original);
      else events.disconnect?.();
      invalidate();
    };
  }, [active, get, input, invalidate]);
  return null;
}
