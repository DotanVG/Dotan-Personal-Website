"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import type { Quality } from "./quality";
import { ARCADE, ARCADE_SCREEN_LOCAL, SURFACES, WHITEBOARD, type StationId, type Vec3 } from "./stations";
import { arcadeScreen, glowSprite, monitorScreen, neon, rug, whiteboard, woodFloor } from "./textures";

export type Fonts = { hand: string; sans: string; mono: string };

type Props = {
  quality: Quality;
  fonts: Fonts;
  reduced: boolean;
  hovered: StationId | null;
  onHover: (s: StationId | null) => void;
  onSelect: (s: StationId) => void;
};

const W = 7.2;
const D = 6.2;
const H = 3;
const Z0 = -3; // back wall
const PINK = "#ff4fa3";
const CYAN = "#3ae8ff";

function useMaterials(fonts: Fonts) {
  return useMemo(() => {
    const floorMap = woodFloor();
    return {
      floor: new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.48, metalness: 0, envMapIntensity: 0.7 }),
      wall: new THREE.MeshStandardMaterial({ color: "#2a2522", roughness: 0.92 }),
      ceiling: new THREE.MeshStandardMaterial({ color: "#141110", roughness: 1 }),
      walnut: new THREE.MeshStandardMaterial({ color: "#5a3620", roughness: 0.42, metalness: 0, envMapIntensity: 0.9 }),
      felt: new THREE.MeshStandardMaterial({ color: "#141313", roughness: 1 }),
      blackMetal: new THREE.MeshStandardMaterial({ color: "#16171a", roughness: 0.35, metalness: 0.8 }),
      alu: new THREE.MeshStandardMaterial({ color: "#c9ccd1", roughness: 0.28, metalness: 1 }),
      plastic: new THREE.MeshStandardMaterial({ color: "#0d0d10", roughness: 0.3, metalness: 0.1 }),
      cabinet: new THREE.MeshPhysicalMaterial({ color: "#121019", roughness: 0.32, metalness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
      fabric: new THREE.MeshStandardMaterial({ map: rug(), roughness: 1 }),
      leather: new THREE.MeshStandardMaterial({ color: "#6b3a22", roughness: 0.55, metalness: 0 }),
      ceramic: new THREE.MeshStandardMaterial({ color: "#a59a8c", roughness: 0.75 }),
      leaf: new THREE.MeshStandardMaterial({ color: "#2f5a2a", roughness: 0.6, side: THREE.DoubleSide }),
      whiteboard: new THREE.MeshPhysicalMaterial({ map: whiteboard(fonts.hand, WHITEBOARD.w, WHITEBOARD.h), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
      monitor: new THREE.MeshStandardMaterial({ color: "#000", emissiveMap: monitorScreen(fonts.sans), emissive: "#fff", emissiveIntensity: 0.9, roughness: 0.42, metalness: 0, envMapIntensity: 0.4 }),
      arcadeScreen: new THREE.MeshStandardMaterial({ color: "#000", emissiveMap: arcadeScreen(fonts.mono), emissive: "#fff", emissiveIntensity: 1, roughness: 0.4, envMapIntensity: 0.4 }),
      sign: new THREE.MeshBasicMaterial({ map: neon("dotan", PINK, `700 190px ${fonts.hand}`), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      marquee: new THREE.MeshBasicMaterial({ map: neon("ARCADE", CYAN, `700 120px ${fonts.mono}`, 1024, 300), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      neonPink: new THREE.MeshBasicMaterial({ color: new THREE.Color(PINK).multiplyScalar(2.2), toneMapped: false }),
      neonCyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(CYAN).multiplyScalar(2), toneMapped: false }),
      glowPink: new THREE.MeshBasicMaterial({ map: glowSprite(), color: PINK, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      glowCyan: new THREE.MeshBasicMaterial({ map: glowSprite(), color: CYAN, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      glowWarm: new THREE.MeshBasicMaterial({ map: glowSprite(), color: "#ffb36b", transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    };
  }, [fonts]);
}
type Mats = ReturnType<typeof useMaterials>;

/** Station click / hover wiring shared by the three stations. */
function useStationEvents(id: StationId, onHover: Props["onHover"], onSelect: Props["onSelect"]) {
  return {
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelect(id);
    },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      onHover(id);
    },
    onPointerOut: () => onHover(null),
  };
}

export function Room({ quality, fonts, reduced, hovered, onHover, onSelect }: Props) {
  const m = useMaterials(fonts);
  const high = quality === "high";

  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hovered]);

  // Hover lifts the station's screen a touch.
  useEffect(() => {
    m.arcadeScreen.emissiveIntensity = hovered === "arcade" ? 1.35 : 1;
    m.monitor.emissiveIntensity = hovered === "computer" ? 1.2 : 0.9;
    m.whiteboard.emissive.set(hovered === "whiteboard" ? "#1a1a1a" : "#000");
  }, [hovered, m]);

  useEffect(
    () => () => {
      for (const mat of Object.values(m)) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    },
    [m],
  );

  return (
    <>
      <color attach="background" args={["#0b0908"]} />
      <fog attach="fog" args={["#0b0908", 9, 18]} />
      <Lights high={high} />
      <Environment resolution={high ? 256 : quality === "low" ? 128 : 64} frames={1} environmentIntensity={0.55}>
        <Lightformer form="rect" intensity={2.2} color="#ffd9b0" position={[0, 4, 0]} rotation-x={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#9fb8ff" position={[-5, 1.5, 2]} rotation-y={Math.PI / 2} scale={[3, 2, 1]} />
        <Lightformer form="rect" intensity={3} color={PINK} position={[0.25, 2.3, -4]} scale={[2, 0.4, 1]} />
        <Lightformer form="rect" intensity={2} color={CYAN} position={[-4, 1.5, -2]} rotation-y={Math.PI / 2} scale={[1, 2, 1]} />
      </Environment>

      <Shell m={m} />
      <SlatWall m={m} />
      <Desk m={m} events={useStationEvents("computer", onHover, onSelect)} />
      <Arcade m={m} reduced={reduced} events={useStationEvents("arcade", onHover, onSelect)} />
      <Whiteboard m={m} events={useStationEvents("whiteboard", onHover, onSelect)} />
      <Lounge m={m} />
      <Plant m={m} position={[-1.2, 0, -2.62]} />

      <ContactShadows frames={1} position={[0, 0.002, 0]} scale={[W, D]} blur={2.4} far={1.6} opacity={0.65} resolution={high ? 512 : 256} color="#000" />
    </>
  );
}

function Lights({ high }: { high: boolean }) {
  const key = useRef<THREE.SpotLight>(null);
  useLayoutEffect(() => {
    key.current?.target.position.set(0, 0.6, -1.6);
    key.current?.target.updateMatrixWorld();
  }, []);
  return (
    <>
      <hemisphereLight args={["#ffd9b0", "#1a1410", 0.5]} />
      <spotLight
        ref={key}
        position={[1.8, 2.95, 1.6]}
        angle={0.95}
        penumbra={0.9}
        intensity={38}
        decay={2}
        color="#ffd2a0"
        castShadow={high}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      <directionalLight position={[-4, 3, 4]} intensity={0.35} color="#a9c1ff" />
      {/* Neon rims and practicals */}
      <pointLight position={[-2.1, 1.9, -1.6]} intensity={3.2} distance={4} decay={2} color={CYAN} />
      <pointLight position={[0.25, 2.2, -2.5]} intensity={2.6} distance={3.5} decay={2} color={PINK} />
      <pointLight position={[-0.55, 1.25, -2.3]} intensity={1.8} distance={2.5} decay={2} color="#ffb36b" />
      <pointLight position={[0.25, 1.1, -2.2]} intensity={0.8} distance={1.8} decay={2} color="#8fb4ff" />
      {high && (
        <>
          <pointLight position={[-3.1, 2.7, -2.6]} intensity={2.2} distance={3.2} decay={2} color="#ffc48a" />
          <pointLight position={[3.1, 2.7, -2.6]} intensity={2.2} distance={3.2} decay={2} color="#ffc48a" />
        </>
      )}
      <pointLight position={[1.75, 2.35, -0.85]} intensity={3.4} distance={4} decay={2} color="#ffe2c4" />
    </>
  );
}

function Shell({ m }: { m: Mats }) {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, Z0 + D / 2]} material={m.floor} receiveShadow>
        <planeGeometry args={[W, D]} />
      </mesh>
      <mesh position={[0, H / 2, Z0]} material={m.wall} receiveShadow>
        <planeGeometry args={[W, H]} />
      </mesh>
      <mesh position={[-W / 2, H / 2, Z0 + D / 2]} rotation-y={Math.PI / 2} material={m.wall} receiveShadow>
        <planeGeometry args={[D, H]} />
      </mesh>
      <mesh position={[W / 2, H / 2, Z0 + D / 2]} rotation-y={-Math.PI / 2} material={m.wall} receiveShadow>
        <planeGeometry args={[D, H]} />
      </mesh>
      <mesh position={[0, H, Z0 + D / 2]} rotation-x={Math.PI / 2} material={m.ceiling}>
        <planeGeometry args={[W, D]} />
      </mesh>
      {/* Baseboards */}
      <mesh position={[0, 0.05, Z0 + 0.01]} material={m.plastic}>
        <boxGeometry args={[W, 0.1, 0.02]} />
      </mesh>
      {/* Rug */}
      <mesh rotation-x={-Math.PI / 2} position={[0.25, 0.006, -1.05]} material={m.fabric} receiveShadow>
        <planeGeometry args={[3, 2]} />
      </mesh>
    </group>
  );
}

/** Acoustic walnut slats behind the desk: one instanced draw call. */
const SLAT_N = 40;
const SLAT_X0 = -1.4;
const SLAT_STEP = 0.085;
function SlatWall({ m }: { m: Mats }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mat = new THREE.Matrix4();
    for (let i = 0; i < SLAT_N; i++) ref.current!.setMatrixAt(i, mat.makeTranslation(SLAT_X0 + i * SLAT_STEP, 1.4, Z0 + 0.035));
    ref.current!.instanceMatrix.needsUpdate = true;
  }, []);
  const width = (SLAT_N - 1) * SLAT_STEP + 0.12;
  return (
    <group>
      <mesh position={[SLAT_X0 + ((SLAT_N - 1) * SLAT_STEP) / 2, 1.4, Z0 + 0.012]} material={m.felt}>
        <planeGeometry args={[width, 2.6]} />
      </mesh>
      <instancedMesh ref={ref} args={[undefined, undefined, SLAT_N]} material={m.walnut} castShadow receiveShadow>
        <boxGeometry args={[0.05, 2.6, 0.04]} />
      </instancedMesh>
      <mesh position={[0.25, 2.33, Z0 + 0.07]} material={m.sign}>
        <planeGeometry args={[1.5, 0.375]} />
      </mesh>
      <mesh position={[0.25, 2.33, Z0 + 0.065]} scale={[2.6, 1.1, 1]} material={m.glowPink}>
        <planeGeometry />
      </mesh>
    </group>
  );
}

type Events = ReturnType<typeof useStationEvents>;

function Desk({ m, events }: { m: Mats; events: Events }) {
  const s = SURFACES.computer;
  const [cx, cy, cz] = s.center;
  return (
    <group {...events}>
      <RoundedBox args={[1.9, 0.045, 0.78]} radius={0.015} smoothness={3} position={[cx, 0.75, -2.55]} material={m.walnut} castShadow receiveShadow />
      {[-0.86, 0.86].map((dx) => (
        <group key={dx} position={[cx + dx, 0, -2.55]}>
          <mesh position={[0, 0.37, 0]} material={m.blackMetal} castShadow>
            <boxGeometry args={[0.04, 0.73, 0.04]} />
          </mesh>
          <mesh position={[0, 0.015, 0]} material={m.blackMetal} castShadow>
            <boxGeometry args={[0.05, 0.03, 0.68]} />
          </mesh>
        </group>
      ))}
      {/* Monitor */}
      <RoundedBox args={[s.w + 0.03, s.h + 0.03, 0.025]} radius={0.008} smoothness={2} position={[cx, cy, cz - 0.014]} material={m.plastic} castShadow />
      <mesh position={[cx, cy, cz]} material={m.monitor}>
        <planeGeometry args={[s.w, s.h]} />
      </mesh>
      <mesh position={[cx, 0.84, cz - 0.06]} material={m.alu} castShadow>
        <boxGeometry args={[0.06, 0.18, 0.02]} />
      </mesh>
      <RoundedBox args={[0.26, 0.012, 0.18]} radius={0.005} smoothness={2} position={[cx, 0.78, cz - 0.02]} material={m.alu} castShadow />
      {/* Keyboard, mouse, mug */}
      <RoundedBox args={[0.42, 0.016, 0.13]} radius={0.006} smoothness={2} position={[cx - 0.02, 0.781, -2.28]} material={m.alu} castShadow />
      <RoundedBox args={[0.06, 0.02, 0.1]} radius={0.009} smoothness={2} position={[cx + 0.33, 0.783, -2.27]} material={m.plastic} castShadow />
      <mesh position={[cx + 0.62, 0.82, -2.4]} material={m.ceramic} castShadow>
        <cylinderGeometry args={[0.04, 0.036, 0.1, 20]} />
      </mesh>
      {/* Desk lamp */}
      <group position={[cx - 0.75, 0.773, -2.6]}>
        <mesh material={m.blackMetal} castShadow>
          <cylinderGeometry args={[0.07, 0.08, 0.02, 24]} />
        </mesh>
        <mesh position={[0.05, 0.22, 0.05]} rotation={[0.35, 0, -0.2]} material={m.blackMetal} castShadow>
          <cylinderGeometry args={[0.008, 0.008, 0.46, 8]} />
        </mesh>
        <mesh position={[0.16, 0.44, 0.17]} rotation={[-0.9, 0, 0.3]} material={m.blackMetal} castShadow>
          <coneGeometry args={[0.07, 0.12, 20, 1, true]} />
        </mesh>
        <mesh position={[0.17, 0.41, 0.19]} scale={0.4} material={m.glowWarm}>
          <planeGeometry />
        </mesh>
      </group>
    </group>
  );
}

/** Side profile of the cabinet in (z, y), extruded across x. */
const CABINET_PROFILE: [number, number][] = [
  [-0.4, 0], [0.3, 0], [0.3, 0.9], [0.44, 0.98], [0.42, 1.06], [0.3, 1.1], [0.2, 1.64], [0.32, 1.68], [0.32, 1.92], [-0.4, 1.92],
];
const HALF = 0.36;
const SIDE = 0.035;

function Arcade({ m, reduced, events }: { m: Mats; reduced: boolean; events: Events }) {
  const side = useMemo(() => {
    const shape = new THREE.Shape(CABINET_PROFILE.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: SIDE, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
    g.rotateY(-Math.PI / 2); // shape x -> local z, extrusion -> -x
    return g;
  }, []);
  // Neon tubes along the front edges of both side panels.
  const tube = useMemo(() => {
    const pts = CABINET_PROFILE.slice(1, 9).map(([z, y]) => new THREE.Vector3(0, y, z + 0.004));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.05), 80, 0.007, 6);
  }, []);
  useEffect(() => () => [side, tube].forEach((g) => g.dispose()), [side, tube]);

  const glow = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (reduced || !glow.current) return;
    (glow.current.material as THREE.MeshBasicMaterial).opacity = 0.28 + Math.sin(clock.elapsedTime * 2.2) * 0.05;
  });

  const scr = ARCADE_SCREEN_LOCAL;
  const tilt = ARCADE.screenTilt;
  return (
    <group position={ARCADE.pos} rotation-y={ARCADE.rotY} {...events}>
      <mesh geometry={side} position-x={HALF + SIDE} material={m.cabinet} castShadow receiveShadow />
      <mesh geometry={side} position-x={-HALF} material={m.cabinet} castShadow receiveShadow />
      {[HALF + SIDE + 0.008, -HALF - 0.008].map((x, i) => (
        <mesh key={x} geometry={tube} position-x={x} material={i ? m.neonPink : m.neonCyan} />
      ))}
      {/* Body */}
      <mesh position={[0, 0.96, -0.39]} material={m.cabinet} castShadow>
        <boxGeometry args={[HALF * 2, 1.92, 0.02]} />
      </mesh>
      <mesh position={[0, 0.45, 0.29]} material={m.cabinet} castShadow>
        <boxGeometry args={[HALF * 2, 0.9, 0.02]} />
      </mesh>
      <mesh position={[0, 0.5, 0.305]} material={m.neonPink}>
        <boxGeometry args={[0.12, 0.012, 0.004]} />
      </mesh>
      {/* Control panel */}
      <group position={[0, 1.03, 0.36]} rotation-x={0.28}>
        <mesh material={m.plastic} castShadow>
          <boxGeometry args={[HALF * 2, 0.03, 0.17]} />
        </mesh>
        <mesh position={[-0.17, 0.05, 0]} material={m.blackMetal}>
          <cylinderGeometry args={[0.008, 0.008, 0.09, 8]} />
        </mesh>
        <mesh position={[-0.17, 0.1, 0]} material={m.neonPink}>
          <sphereGeometry args={[0.025, 16, 12]} />
        </mesh>
        {[0, 0.07, 0.14, 0.21].map((x, i) => (
          <mesh key={x} position={[x, 0.02, i % 2 ? 0.02 : -0.02]} material={i % 2 ? m.neonCyan : m.neonPink}>
            <cylinderGeometry args={[0.018, 0.018, 0.015, 16]} />
          </mesh>
        ))}
      </group>
      {/* Screen in a tilted housing */}
      <group position={scr.center} rotation-x={-tilt}>
        <mesh position={[0, 0, -0.2]} material={m.cabinet}>
          <boxGeometry args={[HALF * 2, scr.h + 0.1, 0.38]} />
        </mesh>
        <mesh position={[0, 0, -0.004]} material={m.plastic}>
          <planeGeometry args={[HALF * 2, scr.h + 0.1]} />
        </mesh>
        <mesh material={m.arcadeScreen}>
          <planeGeometry args={[scr.w, scr.h]} />
        </mesh>
      </group>
      {/* Marquee */}
      <mesh position={[0, 1.8, 0.31]} material={m.plastic}>
        <boxGeometry args={[HALF * 2, 0.22, 0.02]} />
      </mesh>
      <mesh position={[0, 1.8, 0.322]} material={m.marquee}>
        <planeGeometry args={[HALF * 2, 0.2]} />
      </mesh>
      <mesh ref={glow} position={[0, 1.4, 0.5]} scale={[1.6, 1.6, 1]} material={m.glowCyan}>
        <planeGeometry />
      </mesh>
    </group>
  );
}

function Whiteboard({ m, events }: { m: Mats; events: Events }) {
  const { w, h } = WHITEBOARD;
  const [, y] = WHITEBOARD.pos;
  return (
    <group position={WHITEBOARD.pos} rotation-y={WHITEBOARD.rotY} {...events}>
      <mesh material={m.whiteboard}>
        <planeGeometry args={[w, h]} />
      </mesh>
      <RoundedBox args={[w + 0.06, h + 0.06, 0.03]} radius={0.01} smoothness={2} position-z={-0.018} material={m.alu} castShadow />
      {/* Mobile stand: two posts on castered feet */}
      {[-1, 1].map((sx) => (
        <group key={sx} position-x={sx * (w / 2 + 0.06)}>
          <mesh position-y={-(y - 0.05) / 2 + h / 4} material={m.alu} castShadow>
            <boxGeometry args={[0.035, y - 0.05 + h / 2, 0.035]} />
          </mesh>
          <mesh position-y={-y + 0.06} material={m.alu} castShadow>
            <boxGeometry args={[0.05, 0.03, 0.62]} />
          </mesh>
          {[-0.28, 0.28].map((z) => (
            <mesh key={z} position={[0, -y + 0.025, z]} rotation-z={Math.PI / 2} material={m.plastic}>
              <cylinderGeometry args={[0.025, 0.025, 0.03, 12]} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, -h / 2 - 0.04, 0.04]} material={m.alu} castShadow>
        <boxGeometry args={[w * 0.6, 0.02, 0.08]} />
      </mesh>
      {(["#1f4fa8", "#b3262d", "#1b1d22"] as const).map((c, i) => (
        <mesh key={c} position={[-0.2 + i * 0.14, -h / 2 - 0.022, 0.05]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.009, 0.009, 0.12, 10]} />
          <meshStandardMaterial color={c} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/** Leather lounge chair and floor lamp in the front-right corner. */
function Lounge({ m }: { m: Mats }) {
  return (
    <group position={[2.35, 0, 1.25]} rotation-y={-2.3}>
      <RoundedBox args={[0.9, 0.22, 0.82]} radius={0.08} smoothness={4} position={[0, 0.32, 0]} material={m.leather} castShadow receiveShadow />
      <RoundedBox args={[0.9, 0.55, 0.18]} radius={0.08} smoothness={4} position={[0, 0.62, -0.34]} rotation-x={-0.18} material={m.leather} castShadow />
      {[-0.43, 0.43].map((x) => (
        <RoundedBox key={x} args={[0.12, 0.3, 0.78]} radius={0.05} smoothness={3} position={[x, 0.45, 0]} material={m.leather} castShadow />
      ))}
      {[[-0.38, -0.32], [0.38, -0.32], [-0.38, 0.32], [0.38, 0.32]].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 0.11, z]} material={m.walnut} castShadow>
          <cylinderGeometry args={[0.02, 0.014, 0.22, 8]} />
        </mesh>
      ))}
    </group>
  );
}

function Plant({ m, position }: { m: Mats; position: Vec3 }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = 16;
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const len = 0.42 + (i % 3) * 0.12;
      o.position.set(0, 0.42, 0);
      o.rotation.set(0, i * 2.4, 0);
      o.rotateZ(0.25 + (i % 4) * 0.17);
      o.translateY(len / 2);
      o.scale.set(0.07, len / 2, 0.012);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <group position={position}>
      <mesh position={[0, 0.22, 0]} material={m.ceramic} castShadow receiveShadow>
        <cylinderGeometry args={[0.17, 0.13, 0.44, 32]} />
      </mesh>
      <instancedMesh ref={ref} args={[undefined, undefined, n]} material={m.leaf} castShadow>
        <sphereGeometry args={[1, 10, 8]} />
      </instancedMesh>
    </group>
  );
}
