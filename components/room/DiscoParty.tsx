"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { claimPointer, releaseClaim, suppressClick, useRoom } from "./roomStore";
import { BASE_DISCO_SPIN, MAX_DISCO_SPIN, newDiscoSpin, releaseDiscoSpin, stepDiscoSpin } from "./discoSpin";

const UP = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);
const RADIUS = 0.29;
const CENTER_Z = -2.27; // tucked toward the back wall, above the neon sign
const COLORS = ["#68baff", "#ff80db", "#dcecff", "#c2a2ff"];
const SPECKLES = 96;
const MOUNTS = [-0.65, 0.65];
const HEADS = MOUNTS.flatMap((x, bank) => [-0.18, 0, 0.18].map((offset, n) =>
  ({ x: x + offset, color: ["#619bff", "#ec84ff", "#54e7d9", "#ffc671", "#bca8ff", "#74caff"][bank * 3 + n] })));
const shades = ["#a7bed2", "#eef7ff", "#a4c9e5", "#d3c7e4", "#98aec4"];

function surfaceMap() {
  return Array.from({ length: 240 }, (_, n) => {
    const y = 1 - 2 * (n + 0.5) / 240;
    const a = n * Math.PI * (3 - Math.sqrt(5));
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
}

// Horizontal latitude courses: each course has just enough mirrors to stay
// close to square, and adjacent courses are separated by a narrow grout line.
function mirrorShell() {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [];
  const tile = new THREE.Color();
  const rows = 21;
  for (let row = 0; row < rows; row++) {
    const lo = Math.PI * row / rows, hi = Math.PI * (row + 1) / rows;
    const cols = Math.max(3, Math.round(2 * rows * Math.sin((lo + hi) / 2)));
    for (let col = 0; col < cols; col++) {
      const u0 = (col + 0.037) * Math.PI * 2 / cols;
      const u1 = (col + 0.963) * Math.PI * 2 / cols;
      const v0 = lo + 0.006, v1 = hi - 0.006;
      const middle = (lo + hi) / 2, az = (u0 + u1) / 2;
      const normal = [Math.sin(middle) * Math.cos(az), Math.cos(middle), Math.sin(middle) * Math.sin(az)];
      tile.set(shades[(row * 11 + col * 7 + (col * row) % 7) % shades.length]);
      for (const [u, v] of [[u0,v0],[u1,v0],[u0,v1],[u1,v0],[u1,v1],[u0,v1]]) {
        positions.push(RADIUS * Math.sin(v) * Math.cos(u), RADIUS * Math.cos(v), RADIUS * Math.sin(v) * Math.sin(u));
        normals.push(...normal);
        colors.push(tile.r, tile.g, tile.b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geo;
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
  return <DiscoRig active={active} reduced={reduced} bounds={bounds} />;
}

const ignoreRay = () => null;

function DiscoRig({ active, reduced, bounds }: { active: boolean; reduced: boolean; bounds: readonly [number, number, number, number] }) {
  const [width, depth, height, back] = bounds;
  const { gl, scene, camera } = useThree();
  const ball = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const fixtures = useRef<THREE.Group>(null);
  const rig = useRef<THREE.Group>(null);
  const heads = useRef<(THREE.Group | null)[]>([]);
  const speckles = useRef<THREE.InstancedMesh>(null);
  const beams = useRef<(THREE.Mesh | null)[]>([]);
  const lights = useRef<(THREE.SpotLight | null)[]>([]);
  const time = useRef(0);
  const inertia = useRef(newDiscoSpin());
  const grab = useRef<(() => void) | null>(null);
  const { tiles, proxy, rotated, ray, incoming, face, point, target, spots, glow, shell } = useMemo(() => ({
    tiles: surfaceMap(), proxy: new THREE.Object3D(), rotated: new THREE.Vector3(), ray: new THREE.Vector3(),
    incoming: new THREE.Vector3(), face: new THREE.Vector3(), point: new THREE.Vector3(), target: new THREE.Vector3(),
    spots: MOUNTS.map(() => new THREE.Object3D()),
    glow: makeGlow(), shell: mirrorShell(),
  }), []);

  useEffect(() => () => { glow.dispose(); shell.dispose(); }, [glow, shell]);
  useLayoutEffect(() => {
    const mesh = speckles.current;
    if (!mesh) return;
    for (let i = 0; i < SPECKLES; i++) mesh.setColorAt(i, new THREE.Color(COLORS[i % COLORS.length]));
  }, []);
  useLayoutEffect(() => {
    time.current = 0;
    inertia.current = newDiscoSpin();
    if (rig.current) rig.current.visible = active;
    for (const light of lights.current) if (light) light.intensity = 0;
  }, [active, reduced]);
  useEffect(() => () => { grab.current?.(); }, [active, reduced]);
  useEffect(() => {
    // Prepare only party materials against the live scene's light budget
    // during idle time, not synchronously on the lamp-break interaction.
    let cancelled = false;
    const warm = () => {
      if (cancelled || !rig.current) return;
      const group = rig.current;
      const wasVisible = group.visible;
      group.visible = true;
      try {
        if (gl.extensions.has("KHR_parallel_shader_compile")) {
          void gl.compileAsync(group, camera, scene).catch(() => {});
        } else {
          gl.compile(group, camera, scene);
        }
      }
      finally { group.visible = wasVisible; }
    };
    const id = window.setTimeout(warm, 800);
    return () => { cancelled = true; window.clearTimeout(id); };
  }, [gl, camera, scene]);

  const grabBall = (event: ThreeEvent<PointerEvent>) => {
    if (!active || reduced || !ball.current || grab.current || !event.isPrimary || event.button !== 0) return;
    event.stopPropagation();
    const pointer = event.pointerId;
    const originX = event.clientX;
    const originY = event.clientY;
    const canvas = gl.domElement;
    // Measure the apparent ball radius once, allowing the same swipe to feel
    // consistent at different scene zooms. Avoid overreacting to tiny targets.
    const center = ball.current.getWorldPosition(new THREE.Vector3());
    const rim = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(RADIUS).add(center);
    const radius = Math.max(24, Math.abs(rim.project(camera).x - center.project(camera).x) * canvas.clientWidth / 2);
    const scale = 0.72 / radius;
    let horizontal = false;
    let x = originX;
    const history = [{ x, t: event.timeStamp }];
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const dx = e.clientX - originX, dy = e.clientY - originY;
      if (!horizontal) {
        if (Math.hypot(dx, dy) < (e.pointerType === "touch" ? 8 : 4)) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.25) { cancel(); return; }
        horizontal = true;
      }
      const delta = (e.clientX - x) * scale;
      const limit = MAX_DISCO_SPIN * THREE.MathUtils.clamp((e.timeStamp - history[history.length - 1].t) / 1000, 0.008, 0.05);
      inertia.current.angle += THREE.MathUtils.clamp(delta, -limit, limit);
      x = e.clientX;
      history.push({ x, t: e.timeStamp });
      while (history.length > 2 && history[0].t < e.timeStamp - 115) history.shift();
    };
    const clean = () => {
      if (grab.current !== cancel) return false;
      grab.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("resize", cancel);
      canvas.removeEventListener("lostpointercapture", finish);
      releaseClaim(pointer);
      if (horizontal) suppressClick();
      return true;
    };
    const cancel = () => { if (clean() && horizontal) inertia.current.velocity = BASE_DISCO_SPIN; };
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      if (e.type !== "pointerup") { cancel(); return; }
      if (!clean() || !horizontal) return;
      const first = history[0], last = history[history.length - 1];
      releaseDiscoSpin(inertia.current, (last.x - first.x) * scale, last.t - first.t, e.timeStamp - last.t);
    };
    grab.current = cancel;
    claimPointer(pointer, cancel);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("blur", cancel);
    window.addEventListener("resize", cancel);
    canvas.addEventListener("lostpointercapture", finish);
  };

  useFrame((_, dt) => {
    if (!active || !ball.current || !spin.current || !fixtures.current || !speckles.current) return;
    const t = reduced ? 2 : (time.current += Math.min(dt, 0.05));
    const drop = (v: number) => 1 - (1 - THREE.MathUtils.clamp(v, 0, 1)) ** 3;
    const br = drop(t / 0.9);
    const fr = drop((t - 0.12) / 0.86);
    if (!reduced && !grab.current) stepDiscoSpin(inertia.current, Math.min(dt, 0.05));
    const rotation = reduced ? 0.45 : inertia.current.angle;
    const sweep = reduced ? t : rotation / BASE_DISCO_SPIN;
    const cy = height + 0.20 - 0.72 * br;
    ball.current.position.y = cy;
    spin.current.rotation.y = rotation;
    if (process.env.MINI_DEBUG === "1") spin.current.userData.velocity = reduced ? 0 : inertia.current.velocity;
    fixtures.current.position.y = height + 0.10 - 0.45 * fr;
    HEADS.forEach(({x}, i) => {
      target.set(x * -0.48 + Math.sin(sweep * 0.52 + i * 1.65) * 0.88, 0.035, CENTER_Z + Math.cos(sweep * 0.42 + i) * 0.83);
      incoming.set(x, fixtures.current!.position.y - 0.15, CENTER_Z);
      ray.copy(target).sub(incoming);
      const length = ray.length();
      ray.normalize();
      heads.current[i]?.quaternion.setFromUnitVectors(Y, face.copy(ray).negate());
      const beam = beams.current[i];
      if (beam) {
        beam.position.copy(incoming).addScaledVector(ray, length / 2);
        beam.quaternion.setFromUnitVectors(Y, face.copy(ray).negate());
        beam.scale.set(length * 0.35, length, length * 0.35);
        (beam.material as THREE.MeshBasicMaterial).opacity = 0.044 * fr;
      }
      // Actual room lights follow the two middle heads; the other heads
      // use additive beams so six lights never inflate scene shaders.
      if (i % 3 === 1) {
        const bank = Math.floor(i / 3);
        const light = lights.current[bank];
        if (light) {
          light.position.copy(incoming);
          light.intensity = 32 * fr;
          spots[bank].position.copy(target);
          spots[bank].updateMatrixWorld();
        }
      }
    });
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

  return <>
    {spots.map((spot, i) => <primitive key={i} object={spot} />)}
    {MOUNTS.map((x,i) => <spotLight key={x} ref={light => { lights.current[i] = light; }} target={spots[i]}
      position={[x, height, CENTER_Z]} intensity={0} color={HEADS[i * 3 + 1].color} distance={6} penumbra={0.76} angle={0.32} decay={2} />)}
    <group ref={rig} name={active ? "disco-party" : "disco-idle"} visible={active}>
    {HEADS.map(({x,color}, i) => <mesh key={x} ref={m => { beams.current[i] = m; }} raycast={ignoreRay} frustumCulled={false}>
      <coneGeometry args={[0.78, 1, 18, 1, true]} />
      <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </mesh>)}
    <mesh position={[0, height - 0.16, CENTER_Z]} raycast={ignoreRay}>
      <cylinderGeometry args={[0.009, 0.009, 0.52, 6]} />
      <meshStandardMaterial color="#333341" />
    </mesh>
    <group ref={ball} position={[0, height, CENTER_Z]} name="disco-ball">
      {active && !reduced && <mesh onPointerDown={grabBall}>
        <sphereGeometry args={[RADIUS * 1.16, 16, 12]} />
        <meshBasicMaterial visible={false} />
      </mesh>}
      <group name="disco-ball-top" position-y={RADIUS} />
      <group name="disco-ball-bottom" position-y={-RADIUS} />
      <group ref={spin} name="disco-spin">
        <group name="disco-debug-tile" position={[0.27, 0.055, 0.05]} />
        <mesh raycast={ignoreRay}>
          <sphereGeometry args={[0.278, 24, 16]} />
          <meshStandardMaterial color="#1d2230" metalness={0.75} roughness={0.24} />
        </mesh>
        <mesh geometry={shell} raycast={ignoreRay}>
          <meshStandardMaterial vertexColors metalness={0.83} roughness={0.17} envMapIntensity={1.55} />
        </mesh>
      </group>
    </group>
    <group ref={fixtures} position={[0, height, CENTER_Z]} name="disco-fixtures">
      {MOUNTS.map(x => <group key={x} position={[x, 0, 0]}>
        <mesh position-y={0.035} raycast={ignoreRay}>
          <boxGeometry args={[0.55, 0.073, 0.14]} />
          <meshStandardMaterial color="#14161e" metalness={0.55} roughness={0.49} />
        </mesh>
        {[-0.22, 0.22].map(offset => <mesh key={offset} position={[offset, 0.23, 0]} raycast={ignoreRay}>
          <cylinderGeometry args={[0.008, 0.008, 0.42, 6]} />
          <meshStandardMaterial color="#222631" metalness={0.63} roughness={0.4} />
        </mesh>)}
      </group>)}
      {HEADS.map(({x,color}, i) => <group key={x} name={`disco-head-${i}`} position={[x, -0.085, 0]}>
        {[-0.069, 0.069].map(offset => <mesh key={offset} position={[offset, 0.038, 0]} raycast={ignoreRay}>
          <boxGeometry args={[0.023, 0.105, 0.035]} />
          <meshStandardMaterial color="#1d2028" metalness={0.43} roughness={0.52} />
        </mesh>)}
        <group ref={m => { heads.current[i] = m; }} name="disco-moving-head" position-y={-0.024}>
          <mesh raycast={ignoreRay}>
            <cylinderGeometry args={[0.053, 0.067, 0.093, 12]} />
            <meshStandardMaterial color="#101219" metalness={0.5} roughness={0.42} />
          </mesh>
          <mesh position-y={-0.047} raycast={ignoreRay}>
            <cylinderGeometry args={[0.067, 0.07, 0.017, 14]} />
            <meshStandardMaterial color="#333747" metalness={0.65} roughness={0.3} />
          </mesh>
          <mesh position-y={-0.071} raycast={ignoreRay}>
            <cylinderGeometry args={[0.077, 0.103, 0.032, 4, 1, true]} />
            <meshStandardMaterial color="#22242d" metalness={0.45} roughness={0.41} side={THREE.DoubleSide} />
          </mesh>
          <mesh raycast={ignoreRay} position-y={-0.057} rotation-x={Math.PI / 2}>
            <circleGeometry args={[0.052, 14]} />
            <meshBasicMaterial color={color} toneMapped={false} />
          </mesh>
        </group>
      </group>)}
    </group>
    <instancedMesh ref={speckles} args={[undefined, undefined, SPECKLES]} raycast={ignoreRay} frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial map={glow} color="#ffffff" opacity={0.9} depthWrite={false} transparent blending={THREE.AdditiveBlending} toneMapped={false} />
    </instancedMesh>
  </group>
  </>;
}
