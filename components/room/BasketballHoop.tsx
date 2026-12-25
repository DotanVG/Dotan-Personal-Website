"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HOOP, type HoopScore } from "./basketballHoopPhysics";

const COUNT = 30;
const DURATION = 0.95;
const GOLD = ["#ffe5a0", "#ecab68", "#fff4db", "#c3aaff", "#ffe39e"];
const inert = () => {};
const mount = HOOP.center[0] - HOOP.wall;
const [x, y, z] = HOOP.center;

function makeNet() {
  const n = 12;
  const profile = [{ y: -.012, r: .243 }, { y: -.070, r: .232 }, { y: -.132, r: .205 }, { y: -.195, r: .178 }, { y: -.254, r: .149 }, { y: -.308, r: .126 }];
  const tiers = ["#fff1d7", "#fff1d7", "#bd6960", "#b75d56", "#677f9e", "#7188a6"].map(hex => new THREE.Color(hex));
  const point = (i: number, row: number) => {
    const a = (i + row * .5) * 2 * Math.PI / n;
    return new THREE.Vector3(Math.cos(a) * profile[row].r, profile[row].y, mount + Math.sin(a) * profile[row].r);
  };
  const parts: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  function rope(start: THREE.Vector3, end: THREE.Vector3, radius: number, color: THREE.Color) {
    const delta = end.clone().sub(start);
    const segment = new THREE.CylinderGeometry(radius, radius, delta.length(), 5, 1, true);
    segment.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()));
    const center = start.clone().add(end).multiplyScalar(.5);
    segment.translate(center.x, center.y, center.z);
    const colors = new Float32Array(segment.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    segment.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(segment);
  }
  for (let row = 0; row < profile.length; row++) for (let i = 0; i < n; i++) {
    if (row === profile.length - 1) rope(point(i, row), point(i + 1, row), .0041, tiers[row]);
    else {
      rope(point(i, row), point(i, row + 1), .0043, tiers[row]);
      rope(point(i, row), point(i - 1, row + 1), .0043, tiers[row]);
    }
  }
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return geometry;
}

export function BasketballHoop({ score, reduced }: { score: RefObject<HoopScore>; reduced: boolean }) {
  const scene = useThree((s) => s.scene);
  const tray = useRef<THREE.InstancedMesh>(null);
  const display = useRef<THREE.MeshBasicMaterial>(null);
  const scoreFace = useRef<THREE.Mesh>(null);
  const clock = useRef({ total: -1, age: DURATION });
  const net = useMemo(makeNet, []);
  useEffect(() => () => net.dispose(), [net]);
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
        c.fillStyle = "#160f12"; c.fillRect(0, 0, 256, 124);
        c.textAlign = "center";
        c.fillStyle = "#b29884"; c.font = "bold 16px sans-serif";
        c.fillText("B A S K E T S", 128, 25);
        c.strokeStyle = "#563523";
        c.beginPath(); c.moveTo(28, 34); c.lineTo(228, 34); c.stroke();
        c.font = "bold 76px monospace";
        c.fillStyle = "#3b2525"; c.fillText("88", 128, 103);
        c.fillStyle = "#ffd286"; c.shadowColor = "#ef8b43"; c.shadowBlur = 10;
        c.fillText(String(count).padStart(2, "0"), 128, 103, 198);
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
      {/* Opaque, warm enamel backboard in a padded frame; bracket geometry is decorative only. */}
      <mesh name="basketball-backboard" position={[0, .221, .095]} raycast={inert}><boxGeometry args={[.949, .557, .058]} /><meshStandardMaterial color="#352931" roughness={.59} /></mesh>
      <mesh position={[0, .227, .125]} raycast={inert}><planeGeometry args={[.902, .506]} /><meshStandardMaterial color="#e6dac7" roughness={.57} emissive="#ad9078" emissiveIntensity={.13} /></mesh>
      <mesh position={[0, .165, .126]} raycast={inert}><planeGeometry args={[.38, .262]} /><meshStandardMaterial color="#aa3e27" roughness={.5} emissive="#7e2219" emissiveIntensity={.17} /></mesh>
      <mesh position={[0, .165, .127]} raycast={inert}><planeGeometry args={[.337, .22]} /><meshStandardMaterial color="#e6dac7" roughness={.57} emissive="#ad9078" emissiveIntensity={.13} /></mesh>
      <mesh position={[0, -.027, .129]} raycast={inert}><boxGeometry args={[.157, .101, .027]} /><meshStandardMaterial color="#87331f" metalness={.33} roughness={.56} /></mesh>
      <mesh position={[0, -.01, (mount - HOOP.rim + .142) / 2]} raycast={inert}><boxGeometry args={[.108, .032, mount - HOOP.rim - .092]} /><meshStandardMaterial color="#be4226" metalness={.29} roughness={.47} /></mesh>
      <mesh position={[0, -.049, .166]} rotation-x={-.55} raycast={inert}><boxGeometry args={[.089, .081, .024]} /><meshStandardMaterial color="#7e2a20" metalness={.33} roughness={.48} /></mesh>
      <mesh name="basketball-hoop-rim" position={[0, 0, mount]} rotation-x={-Math.PI / 2} raycast={inert}>
        <torusGeometry args={[HOOP.rim, HOOP.wire, 8, 36]} />
        <meshStandardMaterial color="#e54b26" emissive="#9e2f1a" emissiveIntensity={.18} metalness={.24} roughness={.43} />
      </mesh>
      <mesh name="basketball-hoop-net" geometry={net} raycast={inert}>
        <meshStandardMaterial vertexColors emissive="#514541" emissiveIntensity={.22} roughness={.93} />
      </mesh>
      {/* Mount the display left of the hoop at the front of the wall bracket, angled toward the room. */}
      <group position={[-1.31, .18, .20]}>
        <mesh position={[0, 0, -.10]} raycast={inert}><boxGeometry args={[.09, .112, .20]} /><meshStandardMaterial color="#292029" roughness={.7} /></mesh>
        <group rotation-y={-.29}>
          <mesh name="basketball-score-housing" raycast={inert}><boxGeometry args={[.62, .32, .085]} /><meshStandardMaterial color="#49352f" metalness={.25} roughness={.55} /></mesh>
          <mesh position={[0, 0, .044]} raycast={inert}><planeGeometry args={[.59, .293]} /><meshBasicMaterial color="#3d2824" /></mesh>
          <mesh name="basketball-hoop-score" ref={scoreFace} position={[0, 0, .045]} raycast={inert}><planeGeometry args={[.558, .27]} /><meshBasicMaterial ref={display} toneMapped={false} color="#ffffff" /></mesh>
        </group>
      </group>
    </group>
    <instancedMesh ref={tray} name="basketball-hoop-sparks" args={[undefined, undefined, COUNT]} raycast={inert} frustumCulled={false}>
      <octahedronGeometry args={[0.015, 0]} />
      <meshBasicMaterial color="#ffffff" toneMapped={false} />
    </instancedMesh>
  </>;
}
