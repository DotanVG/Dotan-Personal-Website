"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useRoom } from "./roomStore";

const UP = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);
const RADIUS = 0.29;
const CENTER_Z = -0.72;
const COLORS = ["#68baff", "#ff80db", "#dcecff", "#c2a2ff"];
const SPECKLES = 128;
const MOUNTS = [-1.18, 1.18];
const shades = ["#b5c8dd", "#eef7ff", "#83a9c5", "#d1bdde", "#91a0ba"];

function surfaceMap() {
  return Array.from({ length: 224 }, (_, n) => {
    const y = 1 - 2 * (n + 0.5) / 224;
    const a = n * Math.PI * (3 - Math.sqrt(5));
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
}

function makeGlow() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
    const offset = (y * size + x) * 4;
    data[offset] = data[offset + 1] = data[offset + 2] = 255;
    data[offset + 3] = Math.round(255 * (1 - THREE.MathUtils.smoothstep(d, 0.28, 1)));
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function DiscoParty({ reduced, bounds }: { reduced: boolean; bounds: readonly [number, number, number, number] }) {
  const active = useRoom((s) => s.brokenLamps.length === 3);
  return active ? <DiscoRig reduced={reduced} bounds={bounds} /> : null;
}

const ignoreRay = () => null;

function DiscoRig({ reduced, bounds }: { reduced: boolean; bounds: readonly [number, number, number, number] }) {
  const [width, depth, height, back] = bounds;
  const ball = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const fixtures = useRef<THREE.Group>(null);
  const mergedTiles = useRef<THREE.InstancedMesh>(null);
  const speckles = useRef<THREE.InstancedMesh>(null);
  const beams = useRef<(THREE.Mesh | null)[]>([]);
  const lights = useRef<(THREE.SpotLight | null)[]>([]);
  const time = useRef(0);
  const { tiles, proxy, rotated, ray, incoming, face, point, target, spots, glow } = useMemo(() => ({
    tiles: surfaceMap(), proxy: new THREE.Object3D(), rotated: new THREE.Vector3(), ray: new THREE.Vector3(),
    incoming: new THREE.Vector3(), face: new THREE.Vector3(), point: new THREE.Vector3(), target: new THREE.Vector3(),
    spots: MOUNTS.map(() => new THREE.Object3D()),
    glow: makeGlow(),
  }), []);

  useEffect(() => () => glow.dispose(), [glow]);

  useLayoutEffect(() => {
    if (!mergedTiles.current || !speckles.current) return;
    tiles.forEach((tile, i) => {
      proxy.position.copy(tile).multiplyScalar(RADIUS);
      proxy.quaternion.setFromUnitVectors(UP, tile);
      proxy.scale.setScalar(1);
      proxy.updateMatrix();
      mergedTiles.current!.setMatrixAt(i, proxy.matrix);
      mergedTiles.current!.setColorAt(i, new THREE.Color(shades[i % shades.length]));
    });
    mergedTiles.current.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < SPECKLES; i++) speckles.current.setColorAt(i, new THREE.Color(COLORS[i % COLORS.length]));
  }, [tiles, proxy]);

  useFrame((_, dt) => {
    if (!ball.current || !spin.current || !fixtures.current || !speckles.current) return;
    const t = reduced ? 2 : (time.current += Math.min(dt, 0.05));
    const drop = (v: number) => 1 - (1 - THREE.MathUtils.clamp(v, 0, 1)) ** 3;
    const br = drop(t / 0.9);
    const fr = drop((t - 0.12) / 0.86);
    const rotation = reduced ? 0.45 : t * 0.38;
    const cy = height - 0.93 * br;
    ball.current.position.y = cy;
    spin.current.rotation.y = rotation;
    fixtures.current.position.y = height - 0.47 * fr;
    for (let i = 0; i < MOUNTS.length; i++) {
      const light = lights.current[i];
      if (!light) continue;
      light.intensity = 37 * fr;
      target.set(MOUNTS[i] * -0.48 + Math.sin(t * 0.55 + i * 2) * 0.7, 0, CENTER_Z - 0.2);
      spots[i].position.copy(target);
      spots[i].updateMatrixWorld();
      const beam = beams.current[i];
      if (beam) {
        incoming.set(MOUNTS[i], fixtures.current.position.y - 0.09, CENTER_Z);
        ray.copy(target).sub(incoming);
        const length = Math.min(2.35, ray.length());
        ray.normalize();
        beam.position.copy(incoming).addScaledVector(ray, length / 2);
        beam.quaternion.setFromUnitVectors(Y, ray.negate());
        beam.scale.set(length / 2.35, length, length / 2.35);
        (beam.material as THREE.MeshBasicMaterial).opacity = 0.045 * fr;
      }
    }
    for (let i = 0; i < SPECKLES; i++) {
      rotated.copy(tiles[(i * 101) % tiles.length]).applyAxisAngle(Y, rotation);
      point.copy(rotated).multiplyScalar(RADIUS).add(ball.current.position);
      incoming.set(MOUNTS[i % 2], fixtures.current.position.y, CENTER_Z);
      incoming.sub(point).normalize();
      ray.copy(incoming).negate().reflect(rotated);
      let distance = Infinity;
      let nx = 0, ny = 0, nz = 0;
      const hit = (axis: number, pos: number, normal: number) => {
        const v = ray.getComponent(axis);
        if (Math.abs(v) < 0.0001) return;
        const d = (pos - point.getComponent(axis)) / v;
        if (d > 0 && d < distance) {
          distance = d;
          nx = axis === 0 ? normal : 0; ny = axis === 1 ? normal : 0; nz = axis === 2 ? normal : 0;
        }
      };
      hit(0, -width / 2, 1); hit(0, width / 2, -1);
      hit(1, 0, 1); hit(1, height, -1);
      hit(2, back, 1); hit(2, back + depth, -1);
      proxy.scale.setScalar(0);
      if (incoming.dot(rotated) > 0.08 && Number.isFinite(distance) && nz !== -1 && ny !== -1) {
        face.set(nx, ny, nz);
        proxy.position.copy(point).addScaledVector(ray, distance).addScaledVector(face, 0.012);
        if (nz === 1 && Math.abs(proxy.position.x - 0.2) < 2.22) proxy.position.z = Math.max(proxy.position.z, back + 0.12);
        proxy.quaternion.setFromUnitVectors(UP, face);
        proxy.scale.setScalar(br * (0.025 + distance * 0.018));
      }
      proxy.updateMatrix();
      speckles.current.setMatrixAt(i, proxy.matrix);
    }
    speckles.current.instanceMatrix.needsUpdate = true;
  });

  return <group name="disco-party">
    {MOUNTS.map((x, i) => <mesh key={x} ref={m => { beams.current[i] = m; }} raycast={ignoreRay} frustumCulled={false}>
      <coneGeometry args={[0.78, 1, 32, 1, true]} />
      <meshBasicMaterial color={COLORS[i]} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </mesh>)}
    <mesh position={[0, height - 0.45, CENTER_Z]} raycast={ignoreRay}>
      <cylinderGeometry args={[0.009, 0.009, 0.9, 6]} />
      <meshStandardMaterial color="#333341" />
    </mesh>
    <group ref={ball} position={[0, height, CENTER_Z]} name="disco-ball">
      <group ref={spin} name="disco-spin">
        <group name="disco-debug-tile" position={[0.27, 0.055, 0.05]} />
        <mesh raycast={ignoreRay}>
          <sphereGeometry args={[0.278, 24, 16]} />
          <meshStandardMaterial color="#1d2230" metalness={0.75} roughness={0.24} />
        </mesh>
        <instancedMesh ref={mergedTiles} args={[undefined, undefined, tiles.length]} raycast={ignoreRay} frustumCulled={false}>
          <boxGeometry args={[0.057, 0.057, 0.009]} />
          <meshStandardMaterial color="#ffffff" metalness={0.92} roughness={0.16} envMapIntensity={1.5} />
        </instancedMesh>
      </group>
    </group>
    {spots.map((spot, i) => <primitive key={i} object={spot} />)}
    <group ref={fixtures} position={[0, height, CENTER_Z]} name="disco-fixtures">
      {MOUNTS.map((x, i) => <group key={x} position={[x, 0, 0]}>
        <spotLight ref={light => { lights.current[i] = light; }} target={spots[i]} color={COLORS[i]} distance={7} penumbra={0.82} angle={0.42} decay={2} />
        <mesh position-y={0.25} raycast={ignoreRay}>
          <cylinderGeometry args={[0.025, 0.025, 0.52, 8]} />
          <meshStandardMaterial color="#333543" metalness={0.6} roughness={0.45} />
        </mesh>
        <group rotation-z={x < 0 ? 0.33 : -0.33}>
          <mesh raycast={ignoreRay}>
            <cylinderGeometry args={[0.075, 0.125, 0.18, 12]} />
            <meshStandardMaterial color="#242634" metalness={0.6} roughness={0.32} />
          </mesh>
          <mesh raycast={ignoreRay} position-y={-0.094} rotation-x={Math.PI / 2}>
            <circleGeometry args={[0.103, 16]} />
            <meshBasicMaterial color={COLORS[i]} toneMapped={false} />
          </mesh>
        </group>
      </group>)}
    </group>
    <instancedMesh ref={speckles} args={[undefined, undefined, SPECKLES]} raycast={ignoreRay} frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial map={glow} color="#ffffff" opacity={0.9} depthWrite={false} transparent blending={THREE.AdditiveBlending} toneMapped={false} />
    </instancedMesh>
  </group>;
}
