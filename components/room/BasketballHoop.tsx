"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { HOOP, type HoopScore } from "./basketballHoopPhysics";

const COUNT = 30;
const DURATION = 0.95;
const GOLD = ["#ffe5a0", "#ecab68", "#fff4db", "#c3aaff", "#ffe39e"];
const inert = () => {};
const mount = HOOP.center[0] - HOOP.wall;
const [x, y, z] = HOOP.center;

function makeNet() {
  const n = 12;
  const rows = [0, 1, 2, 3];
  const point = (i: number, row: number) => {
    const a = (i + row * 0.5) * 2 * Math.PI / n;
    const r = HOOP.rim - row * 0.023;
    return [Math.cos(a) * r, -row * 0.071, mount + Math.sin(a) * r];
  };
  const verts: number[] = [];
  for (const row of rows) for (let i = 0; i < n; i++) {
    if (row === rows.length - 1) verts.push(...point(i, row), ...point(i + 1, row));
    else verts.push(...point(i, row), ...point(i, row + 1), ...point(i, row), ...point(i - 1, row + 1));
  }
  return new Float32Array(verts);
}

export function BasketballHoop({ score, reduced }: { score: RefObject<HoopScore>; reduced: boolean }) {
  const scene = useThree((s) => s.scene);
  const tray = useRef<THREE.InstancedMesh>(null);
  const display = useRef<THREE.MeshBasicMaterial>(null);
  const scoreFace = useRef<THREE.Mesh>(null);
  const clock = useRef({ total: -1, age: DURATION });
  const net = useMemo(makeNet, []);
  const pieces = useMemo(() => ({
    object: new THREE.Object3D(),
    colors: GOLD.map(c => new THREE.Color(c)),
    directions: Array.from({ length: COUNT }, (_, i) => ({
      angle: i * 2.39996,
      speed: 0.20 + 0.55 * (0.5 + 0.5 * Math.cos(i * 8.92)),
      lift: 0.38 + 0.88 * (0.5 + 0.5 * Math.sin(i * 6.61)),
    })),
    canvas: document.createElement("canvas"),
  }), []);

  useLayoutEffect(() => {
    if (tray.current) {
      tray.current.count = 0;
      tray.current.layers.set(1); // exclude transient particles from contact shadows
      for (let i = 0; i < COUNT; i++) tray.current.setColorAt(i, pieces.colors[i % GOLD.length]);
      if (tray.current.instanceColor) tray.current.instanceColor.needsUpdate = true;
    }
  }, [pieces]);

  useEffect(() => {
    const canvas = pieces.canvas;
    canvas.width = 256;
    canvas.height = 124;
    const mat = display.current;
    if (!mat) return;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    mat.map = map;
    mat.needsUpdate = true;
    clock.current.total = -1;
    return () => map.dispose();
  }, [pieces]);


  useEffect(() => {
    if (process.env.MINI_DEBUG !== "1") return;
    const w = window as unknown as { __roomHoop?: () => { total: number; sparks: number; ball?: number[] } };
    w.__roomHoop = () => ({ total: score.current.total, sparks: tray.current?.count ?? 0, ball: scene.getObjectByName("ball")?.position.toArray() });
    return () => { delete w.__roomHoop; };
  }, [scene, score]);

  useFrame((_, dt) => {
    const count = score.current.total;
    const memo = clock.current;
    const mesh = tray.current;
    if (memo.total !== count) {
      const prev = memo.total;
      memo.total = count;
      memo.age = prev >= 0 && count > prev && !reduced ? 0 : DURATION;
      if (scoreFace.current) scoreFace.current.userData.total = count;
      const c = pieces.canvas.getContext("2d");
      const map = display.current?.map;
      if (c && map) {
        c.fillStyle = "#100e12"; c.fillRect(0, 0, 256, 124);
        c.textAlign = "center";
        c.fillStyle = "#b99a79"; c.font = "bold 15px monospace";
        c.fillText("H O O P S", 128, 28);
        c.fillStyle = "#ffc572"; c.shadowColor = "#ea8b44"; c.shadowBlur = 10; c.font = "bold 64px monospace";
        c.fillText(String(count).padStart(2, "0"), 128, 97, 220);
        c.shadowBlur = 0;
        map.needsUpdate = true;
      }
    }
    if (!mesh || reduced || memo.age >= DURATION) {
      if (mesh && mesh.count) mesh.count = 0;
      return;
    }
    memo.age = Math.min(DURATION, memo.age + Math.min(dt, 0.075));
    const age = memo.age;
    const scale = Math.pow(1 - age / DURATION, 0.85);
    mesh.count = COUNT;
    for (const [i, p] of pieces.directions.entries()) {
      const distance = 0.06 + age * p.speed;
      pieces.object.position.set(
        x + Math.cos(p.angle) * distance,
        y + p.lift * age - 0.75 * age * age,
        z + Math.sin(p.angle) * distance,
      );
      pieces.object.rotation.set(age * 2 + i, -age * 3, age * 2);
      pieces.object.scale.setScalar(scale);
      pieces.object.updateMatrix();
      mesh.setMatrixAt(i, pieces.object.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <>
    <group name="basketball-hoop-assembly" position={[HOOP.wall, y, z]} rotation-y={Math.PI / 2}>
      {/* A compact rec-room backboard with burnt-orange rim, old-school net and LED score box. */}
      <mesh position={[0, 0.18, 0.029]} raycast={inert}><boxGeometry args={[0.72, 0.49, 0.050]} /><meshStandardMaterial color="#25212a" roughness={0.8} /></mesh>
      <mesh position={[0, 0.18, 0.056]} raycast={inert}><planeGeometry args={[0.66, 0.43]} /><meshStandardMaterial color="#777180" emissive="#6e6278" emissiveIntensity={0.22} roughness={0.66} /></mesh>
      <mesh position={[0, 0.15, 0.058]} raycast={inert}><planeGeometry args={[0.35, 0.23]} /><meshBasicMaterial color="#e6d9c9" /></mesh>
      <mesh position={[0, 0.15, 0.059]} raycast={inert}><planeGeometry args={[0.322, 0.202]} /><meshStandardMaterial color="#777180" emissive="#6e6278" emissiveIntensity={0.22} roughness={0.66} /></mesh>
      <mesh position={[0, -0.008, (mount - HOOP.rim + 0.05) / 2]} raycast={inert}><boxGeometry args={[0.11, 0.037, mount - HOOP.rim + 0.04]} /><meshStandardMaterial color="#311d1a" roughness={0.65} /></mesh>
      <mesh name="basketball-hoop-rim" position={[0, 0, mount]} rotation-x={-Math.PI / 2} raycast={inert}>
        <torusGeometry args={[HOOP.rim, HOOP.wire, 8, 36]} />
        <meshStandardMaterial color="#ed7640" emissive="#ee5b24" emissiveIntensity={0.28} metalness={0.29} roughness={0.42} />
      </mesh>
      <lineSegments raycast={inert}>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[net, 3]} /></bufferGeometry>
        <lineBasicMaterial color="#dfcdc0" transparent opacity={0.88} />
      </lineSegments>
      <group position={[-0.56, 0.28, 0.028]}>
        <mesh raycast={inert}><boxGeometry args={[0.30, 0.164, 0.052]} /><meshStandardMaterial color="#483532" roughness={0.8} /></mesh>
        <mesh name="basketball-hoop-score" ref={scoreFace} position={[0, 0, 0.0263]} raycast={inert}><planeGeometry args={[0.273, 0.132]} /><meshBasicMaterial ref={display} toneMapped={false} color="#ffffff" /></mesh>
      </group>
    </group>
    <instancedMesh ref={tray} name="basketball-hoop-sparks" args={[undefined, undefined, COUNT]} raycast={inert} frustumCulled={false}>
      <octahedronGeometry args={[0.015, 0]} />
      <meshBasicMaterial color="#ffffff" toneMapped={false} />
    </instancedMesh>
  </>;
}
