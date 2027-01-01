"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { selectedProjectImages } from "@/content/selected-project-images";
import type { Quality } from "./quality";
import { ARCADE, ARCADE_SCREEN_LOCAL, WHITEBOARD, WHITEBOARD_MARKER_DEPTH, WHITEBOARD_MARKER_Y, surfaceFor, type StationId, type Vec3 } from "./stations";
import { arcadeScreen, glowSprite, monitorScreen, neon, rug, sizedSrc, whiteboard, whiteboardPainter, woodFloor } from "./textures";
import { CABINET_HALF as HALF, CABINET_PROFILE, CABINET_SIDE as SIDE, BOARD_SUPPORT, CONTROL_PANEL, DESK_SUPPORT, DESK_DETAILS, deskDetailPosition, DUCKS, LOUNGE, LOUNGE_LEG, POSTERS } from "./layout";
import { RUG, type RestingPropSources } from "./physics";
import { DiscoParty } from "./DiscoParty";
import { GrabProps, LiveLayer, MugCoaster, PendantLamps, Reactive, StationGlow, usePropMats } from "./Interactive";
import { breathe, neonLevel } from "./flicker";
import { clickSuppressed, useRoom } from "./roomStore";
import { spotlightStep } from "./spotlight";
import { CoinDoor, coinDoorEnabled } from "./CoinDoor";
import { whiteboardPose } from "./whiteboardFlip";
import { setRoomCursor } from "./roomCursor";
import { BOARD_ERASER_X, BOARD_INKS, BOARD_MARKERS } from "./whiteboardContent";

export type Fonts = { hand: string; sans: string; mono: string };

type Props = {
  quality: Quality;
  fonts: Fonts;
  reduced: boolean;
  /** Coarse pointer: lamps need a harder pull to tear (STEVE-SPEC §3). */
  touch: boolean;
  hovered: StationId | null;
  /** Hover/keyboard or touch focus: its lamp spotlights it (unless torn) and its rim glows. */
  focus: StationId | null;
  onHover: (s: StationId | null) => void;
  onSelect: (s: StationId) => void;
};

const W = 7.2;
const D = 6.2;
const H = 3;
const Z0 = -3; // back wall
// Keep the sign below the pendant but above the pivot monitor in both phone orientations.
const SIGN_Y = 2;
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
      whiteboard: new THREE.MeshPhysicalMaterial({ map: whiteboard(fonts.hand), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
      whiteboardBack: new THREE.MeshPhysicalMaterial({ map: whiteboard(fonts.hand, "back"), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
      monitor: new THREE.MeshStandardMaterial({ color: "#000", emissiveMap: monitorScreen(fonts.sans), emissive: "#fff", emissiveIntensity: 0.9, roughness: 0.42, metalness: 0, envMapIntensity: 0.4 }),
      arcadeScreen: new THREE.MeshStandardMaterial({ color: "#000", emissiveMap: arcadeScreen(fonts.mono), emissive: "#fff", emissiveIntensity: 1, roughness: 0.4, envMapIntensity: 0.4 }),
      sign: new THREE.MeshBasicMaterial({ map: neon("Dotan", PINK, `700 190px ${fonts.hand}`), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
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
      if (!clickSuppressed()) onSelect(id); // the end of a drag is not a click
    },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      onHover(id);
    },
    onPointerOut: () => onHover(null),
  };
}

export function Room({ quality, fonts, reduced, touch, hovered, focus, onHover, onSelect }: Props) {
  const looseContacts = useMemo<RestingPropSources>(() => new Set(), []);
  const [torn, setTorn] = useState<Partial<Record<StationId, boolean>>>({});
  const dragging = useRoom((s) => s.dragging);
  const spot = !dragging && focus && !torn[focus] ? focus : null;
  const rim = dragging ? null : focus;
  const m = useMaterials(fonts);
  const propMats = usePropMats();
  const high = quality === "high";

  useEffect(() => {
    if (dragging) return;
    if (hovered) setRoomCursor("pointer");
    else setRoomCursor("", "pointer");
    return () => {
      setRoomCursor("", "pointer");
    };
  }, [hovered, dragging]);

  // Hover lifts the station's screen a touch.
  useEffect(() => {
    const lit = dragging ? null : touch ? focus : hovered;
    m.arcadeScreen.emissiveIntensity = lit === "arcade" ? (touch ? 1.55 : 1.35) : 1;
    m.monitor.emissiveIntensity = lit === "computer" ? (touch ? 1.45 : 1.2) : 0.9;
    m.whiteboard.emissive.set(lit === "whiteboard" ? (touch ? "#2f2a24" : "#1a1a1a") : "#000");
  }, [hovered, focus, touch, dragging, m]);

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
      <LiveLayer />
      <Lights high={high} m={m} reduced={reduced} spotlight={spot !== null} />
      <RoomEnvironment />

      <Shell m={m} />
      <SlatWall m={m} />
      <Desk m={m} events={useStationEvents("computer", onHover, onSelect)} />
      <Arcade m={m} reduced={reduced} events={useStationEvents("arcade", onHover, onSelect)} />
      <Whiteboard m={m} hand={fonts.hand} events={useStationEvents("whiteboard", onHover, onSelect)} />
      <Reactive kind="squash" reduced={reduced} position={LOUNGE.pos} rotation-y={LOUNGE.rotY}>
        <Lounge m={m} />
      </Reactive>
      <Reactive kind="sway" reduced={reduced} position={[-1.2, 0, -2.62]}>
        <Plant m={m} />
      </Reactive>
      <Posters reduced={reduced} />
      <GrabProps looseContacts={looseContacts} reduced={reduced} mats={propMats} />
      <PendantLamps looseContacts={looseContacts} reduced={reduced} touch={touch} spot={spot} high={high} onTorn={(id, value) => setTorn((last) => ({ ...last, [id]: value }))} />
      <DiscoParty reduced={reduced} bounds={[W, D, H, Z0]} />
      <StationGlow glow={rim} reduced={reduced} />

      <ContactShadows frames={1} position={[0, 0.002, 0]} scale={[W, D]} blur={2.4} far={1.6} opacity={0.65} resolution={high ? 512 : 256} color="#000" />
    </>
  );
}

/** Soft studio panels: [color, intensity, position, scale]. Each faces the room's centre. */
const PANELS: [string, number, Vec3, Vec3][] = [
  ["#ffd9b0", 2.2, [0, 4, 0], [6, 4, 1]],
  ["#9fb8ff", 1.2, [-5, 1.5, 2], [3, 2, 1]],
  [PINK, 3, [0.25, SIGN_Y - 0.03, -4], [2, 0.4, 1]],
  [CYAN, 2, [-4, 1.5, -2], [1, 2, 1]],
];

/**
 * Reflections: four emissive panels baked once into a PMREM environment map. Same look as
 * drei's <Environment> with <Lightformer>s, without the HDR/EXR loaders it ships (~23 kB gz).
 */
function RoomEnvironment() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    const env = new THREE.Scene();
    const geo = new THREE.PlaneGeometry();
    for (const [color, intensity, pos, scale] of PANELS) {
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide, toneMapped: false }));
      mesh.position.set(...pos);
      mesh.scale.set(...scale);
      mesh.lookAt(0, 0, 0);
      env.add(mesh);
    }
    const pmrem = new THREE.PMREMGenerator(gl);
    // ponytail: fixed 256 px cube (three r170 has no size option), upgrade when three >= r171
    const target = pmrem.fromScene(env, 0, 0.1, 100);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();
    geo.dispose();
    env.traverse((o) => (o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).dispose());
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene]);
  return null;
}

function Lights({ high, m, reduced, spotlight }: { high: boolean; m: Mats; reduced: boolean; spotlight: boolean }) {
  const exposure = useRef(0);
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    const initial = gl.toneMappingExposure;
    return () => { gl.toneMappingExposure = initial; };
  }, [gl]);
  useFrame((_, dt) => {
    const before = exposure.current;
    exposure.current = spotlightStep(before, spotlight, dt, reduced);
    if (before !== exposure.current) gl.toneMappingExposure = 1.1 * (1 - 0.6 * exposure.current);
  });
  const key = useRef<THREE.SpotLight>(null);
  const pink = useRef<THREE.PointLight>(null);
  const cyan = useRef<THREE.PointLight>(null);
  const warm = useRef<THREE.PointLight>(null);
  useLayoutEffect(() => {
    key.current?.target.position.set(0, 0.6, -1.6);
    key.current?.target.updateMatrixWorld();
    // Props and lamps live on layer 1 (see Interactive): they still cast shadows.
    key.current?.shadow.camera.layers.enable(1);
  }, []);
  const base = useMemo(
    () => ({ sign: m.sign.color.clone(), marquee: m.marquee.color.clone(), pink: m.neonPink.color.clone(), cyan: m.neonCyan.color.clone() }),
    [m],
  );
  // Neon: a faint buzz and the odd stutter, spilling onto the walls through the neon lights.
  // The room's warm practical drifts and breathes a little. Nothing moves with reduced motion.
  useFrame(({ clock }) => {
    if (reduced) return;
    const t = clock.elapsedTime;
    const sign = neonLevel(t, 1);
    const cab = neonLevel(t, 2.7);
    m.sign.color.copy(base.sign).multiplyScalar(sign);
    m.glowPink.opacity = 0.35 * (0.6 + 0.4 * sign);
    m.marquee.color.copy(base.marquee).multiplyScalar(cab);
    m.glowCyan.opacity = (0.28 + Math.sin(t * 2.2) * 0.04) * (0.6 + 0.4 * cab);
    m.neonPink.color.copy(base.pink).multiplyScalar(0.85 + 0.15 * cab);
    m.neonCyan.color.copy(base.cyan).multiplyScalar(0.85 + 0.15 * cab);
    if (pink.current) pink.current.intensity = 2.6 * sign;
    if (cyan.current) cyan.current.intensity = 3.2 * cab;
    if (key.current) key.current.intensity = 38 * breathe(t, 11, 0.04);
    if (warm.current) {
      warm.current.position.set(1.75 + Math.sin(t * 0.23) * 0.12, 2.35, -0.85 + Math.cos(t * 0.17) * 0.1);
      warm.current.intensity = 3.4 * breathe(t, 7.3, 0.05);
    }
  });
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
      <pointLight ref={cyan} position={[-2.1, 1.9, -1.6]} intensity={3.2} distance={4} decay={2} color={CYAN} />
      <pointLight ref={pink} position={[0.25, SIGN_Y - 0.13, -2.5]} intensity={2.6} distance={3.5} decay={2} color={PINK} />
      <pointLight position={[-0.55, 1.25, -2.3]} intensity={1.8} distance={2.5} decay={2} color="#ffb36b" />
      <pointLight position={[0.25, 1.1, -2.2]} intensity={0.8} distance={1.8} decay={2} color="#8fb4ff" />
      {high && (
        <>
          <pointLight position={[-3.1, 2.7, -2.6]} intensity={2.2} distance={3.2} decay={2} color="#ffc48a" />
          <pointLight position={[3.1, 2.7, -2.6]} intensity={2.2} distance={3.2} decay={2} color="#ffc48a" />
        </>
      )}
      <pointLight ref={warm} position={[1.75, 2.35, -0.85]} intensity={3.4} distance={4} decay={2} color="#ffe2c4" />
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
      <mesh rotation-x={-Math.PI / 2} position={[RUG.x, 0.006, RUG.z]} material={m.fabric} receiveShadow>
        <planeGeometry args={[RUG.width, RUG.depth]} />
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
      <mesh name="neon-sign" position={[0.25, SIGN_Y, Z0 + 0.07]} material={m.sign}>
        <planeGeometry args={[1.5, 0.375]} />
      </mesh>
      <mesh position={[0.25, SIGN_Y, Z0 + 0.065]} scale={[2.6, 1.1, 1]} material={m.glowPink}>
        <planeGeometry />
      </mesh>
    </group>
  );
}

type Events = ReturnType<typeof useStationEvents>;

function Desk({ m, events }: { m: Mats; events: Events }) {
  const size = useThree((state) => state.size);
  const s = surfaceFor("computer", size.width, size.height);
  const [cx, cy, cz] = s.center;
  return (
    <group name="wheel-station-computer" {...events}>
      <RoundedBox args={[1.9, 0.045, 0.78]} radius={0.015} smoothness={3} position={[cx, 0.75, -2.55]} material={m.walnut} castShadow receiveShadow />
      {DESK_SUPPORT.offsets.map((dx) => (
        <group key={dx} position={[cx + dx, 0, DESK_SUPPORT.z]}>
          <mesh position={[0, DESK_SUPPORT.upright.y, 0]} material={m.blackMetal} castShadow>
            <boxGeometry args={DESK_SUPPORT.upright.size} />
          </mesh>
          <mesh position={[0, DESK_SUPPORT.foot.y, 0]} material={m.blackMetal} castShadow>
            <boxGeometry args={DESK_SUPPORT.foot.size} />
          </mesh>
        </group>
      ))}
      {/* Monitor */}
      <RoundedBox args={[s.w + 0.03, s.h + 0.03, 0.025]} radius={0.008} smoothness={2} position={[cx, cy, cz - 0.014]} material={m.plastic} castShadow />
      <mesh name="computer-monitor-face" position={[cx, cy, cz]} material={m.monitor}>
        <planeGeometry args={[s.w, s.h]} />
      </mesh>
      <mesh position={deskDetailPosition(s.center, DESK_DETAILS.monitorStem.offset)} material={m.alu} castShadow>
        <boxGeometry args={DESK_DETAILS.monitorStem.size} />
      </mesh>
      <RoundedBox args={DESK_DETAILS.monitorFoot.size} radius={0.005} smoothness={2} position={deskDetailPosition(s.center, DESK_DETAILS.monitorFoot.offset)} material={m.alu} castShadow />
      <MugCoaster />
      {/* Keyboard and mouse (the mug is a grabbable prop) */}
      <RoundedBox args={DESK_DETAILS.keyboard.size} radius={0.006} smoothness={2} position={deskDetailPosition(s.center, DESK_DETAILS.keyboard.offset)} material={m.alu} castShadow />
      <RoundedBox args={DESK_DETAILS.mouse.size} radius={0.009} smoothness={2} position={deskDetailPosition(s.center, DESK_DETAILS.mouse.offset)} material={m.plastic} castShadow />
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


/**
 * Joystick and buttons mirror the player's input (brief §3): the stick leans the way they
 * push, a pressed button sinks and lights up. Reads the store every frame, never re-renders.
 */
function ArcadeControls({ m, reduced }: { m: Mats; reduced: boolean }) {
  const stick = useRef<THREE.Group>(null);
  const knob = useRef<THREE.Mesh>(null);
  const dimmed = useRef(false);
  const buttons = useRef<(THREE.Mesh | null)[]>([]);
  const glows = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useMemo(
    () =>
      CONTROL_PANEL.buttons.map((_, i) => {
        const c = new THREE.Color(i % 2 ? CYAN : PINK);
        return { mat: new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.1), toneMapped: false }), base: c, glow: new THREE.MeshBasicMaterial({ map: m.glowPink.map, color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }) };
      }),
    [m],
  );
  useEffect(() => () => mats.forEach((x) => (x.mat.dispose(), x.glow.dispose())), [mats]);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => useRoom.subscribe((state, before) => {
    if (state.arcade !== before.arcade || state.arcadeGutters !== before.arcadeGutters) invalidate();
  }), [invalidate]);
  const tilt = useRef({ x: 0, y: 0, b: [0, 0, 0, 0] });
  useFrame((_, delta) => {
    const { arcade: a, arcadeGutters } = useRoom.getState();
    const t = tilt.current;
    const k = reduced ? 1 : 1 - Math.exp(-delta * 22);
    const placementChanged = dimmed.current !== arcadeGutters;
    if (placementChanged && knob.current) knob.current.material = arcadeGutters ? m.blackMetal : m.neonPink;
    dimmed.current = arcadeGutters;
    if (!placementChanged && !a.x && !a.y && !a.buttons && Math.abs(t.x) + Math.abs(t.y) + t.b.reduce((s, v) => s + v, 0) < 1e-3) return;
    t.x += (a.x - t.x) * k;
    t.y += (a.y - t.y) * k;
    if (stick.current) stick.current.rotation.set(-t.y * 0.38, 0, -t.x * 0.38);
    for (let i = 0; i < 4; i++) {
      const on = (a.buttons >> i) & 1;
      t.b[i] += (on - t.b[i]) * (on ? 1 : k * 0.6);
      const b = buttons.current[i];
      if (b) b.position.y = 0.02 - 0.007 * t.b[i];
      mats[i].mat.color.copy(mats[i].base).multiplyScalar((arcadeGutters ? 0.22 : 1.1) + 2.4 * t.b[i]);
      mats[i].glow.opacity = 0.7 * t.b[i];
      const g = glows.current[i];
      if (g) g.visible = t.b[i] > 0.01;
    }
    // Live iframes use demand rendering; finish each stick/button transition on demand.
    if (Math.abs(t.x - a.x) + Math.abs(t.y - a.y) + t.b.reduce((sum, v, i) => sum + Math.abs(v - ((a.buttons >> i) & 1)), 0) > .003) invalidate();
  });
  const [sx, , sz] = CONTROL_PANEL.stick;
  return (
    <group position={CONTROL_PANEL.pos} rotation-x={CONTROL_PANEL.tiltX}>
      <mesh material={m.plastic} castShadow>
        <boxGeometry args={[HALF * 2, 0.03, 0.17]} />
      </mesh>
      <mesh position={[sx, 0.016, sz]} material={m.blackMetal}>
        <cylinderGeometry args={[0.03, 0.034, 0.006, 20]} />
      </mesh>
      <group ref={stick} position={[sx, 0.015, sz]}>
        <mesh position-y={0.028} material={m.blackMetal}>
          <cylinderGeometry args={[0.007, 0.007, 0.056, 8]} />
        </mesh>
        <mesh ref={knob} position-y={CONTROL_PANEL.stickTop - 0.015 - 0.021} material={m.neonPink}>
          <sphereGeometry args={[0.021, 16, 12]} />
        </mesh>
      </group>
      {CONTROL_PANEL.buttons.map((x, i) => (
        <group key={x} position={[x, 0, i % 2 ? 0.02 : -0.02]}>
          <mesh
            ref={(b) => {
              buttons.current[i] = b;
            }}
            position-y={0.02}
            material={mats[i].mat}
          >
            <cylinderGeometry args={[0.018, 0.018, 0.015, 16]} />
          </mesh>
          <mesh
            ref={(g) => {
              glows.current[i] = g;
            }}
            position-y={0.03}
            rotation-x={-Math.PI / 2}
            scale={0.13}
            material={mats[i].glow}
            visible={false}
          >
            <planeGeometry />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function DecorativeDuck({ model }: { model: keyof typeof DUCKS }) {
  const { support: [x, y, z], yaw, scale } = DUCKS[model];
  const [scene, setScene] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let active = true;
    let loaded: THREE.Group | undefined;
    function dispose(group: THREE.Group) {
      group.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
    }
    // A missing decoration must never prevent the room from loading.
    import("three/examples/jsm/loaders/GLTFLoader.js")
      .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(`/models/${model}-duck.glb`))
      .then(({ scene }) => {
        if (!active) return dispose(scene);
        scene.traverse((object) => {
          object.raycast = () => {};
          if (object instanceof THREE.Mesh) object.castShadow = true;
        });
        loaded = scene;
        setScene(scene);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (loaded) dispose(loaded);
    };
  }, [model]);

  return scene && <primitive object={scene} name={`${model}-duck`} position={[x, y + 0.0438 * scale, z]} rotation-y={yaw} scale={scale} />;
}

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


  const scr = ARCADE_SCREEN_LOCAL;
  const tilt = ARCADE.screenTilt;
  return (
    <group name="wheel-station-arcade" position={ARCADE.pos} rotation-y={ARCADE.rotY} {...events}>
      <DecorativeDuck model="spider" />
      <mesh geometry={side} position-x={HALF + SIDE} material={m.cabinet} castShadow receiveShadow />
      <mesh geometry={side} position-x={-HALF} material={m.cabinet} castShadow receiveShadow />
      {[HALF + SIDE + 0.008, -HALF - 0.008].map((x, i) => (
        <mesh key={x} geometry={tube} position-x={x} material={i ? m.neonPink : m.neonCyan} />
      ))}
      {/* Body */}
      <mesh position={[0, 0.96, -0.39]} material={m.cabinet} castShadow>
        <boxGeometry args={[HALF * 2, 1.92, 0.02]} />
      </mesh>
      <mesh position={[0, 0.45, 0.29]} material={coinDoorEnabled ? undefined : m.cabinet} castShadow>
        <boxGeometry args={[HALF * 2, 0.9, 0.02]} />
        {coinDoorEnabled && <meshStandardMaterial color="#15151b" roughness={0.74} metalness={0.18} />}
      </mesh>
      {coinDoorEnabled ? <CoinDoor /> : (
        <mesh position={[0, 0.5, 0.305]} material={m.neonPink}>
          <boxGeometry args={[0.12, 0.012, 0.004]} />
        </mesh>
      )}
      <ArcadeControls m={m} reduced={reduced} />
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
      <mesh position={[0, 1.4, 0.5]} scale={[1.6, 1.6, 1]} material={m.glowCyan}>
        <planeGeometry />
      </mesh>
    </group>
  );
}

function Whiteboard({ m, hand, events }: { m: Mats; hand: string; events: Events }) {
  const { w, h } = WHITEBOARD;
  const { x, post, foot, caster } = BOARD_SUPPORT;
  const hinge = useRef<THREE.Group>(null);
  const eraser = useRef<THREE.Group>(null);
  const markers = useRef<(THREE.Group | null)[]>([]);
  const paint = useMemo(() => ({
    front: whiteboardPainter(m.whiteboard.map!, hand, "front"),
    back: whiteboardPainter(m.whiteboardBack.map!, hand, "back"),
  }), [m, hand]);
  const prev = useRef<{ strokes: ReturnType<typeof useRoom.getState>["boardStrokes"]; detail: string | null }>(null);
  useFrame(() => {
    if (hinge.current) hinge.current.rotation.x = whiteboardPose.angle;
    if (eraser.current) eraser.current.visible = whiteboardPose.marker !== "eraser";
    markers.current.forEach((mesh, i) => { if (mesh) mesh.visible = whiteboardPose.marker !== BOARD_MARKERS[i].ink; });
    const { boardStrokes } = useRoom.getState();
    if (prev.current?.strokes !== boardStrokes) paint.front(boardStrokes, null);
    if (prev.current?.strokes !== boardStrokes || prev.current.detail !== whiteboardPose.detail) {
      paint.back(boardStrokes, whiteboardPose.detail);
      prev.current = { strokes: boardStrokes, detail: whiteboardPose.detail };
    }
  });
  return (
    <group name="wheel-station-whiteboard" position={WHITEBOARD.pos} rotation-y={WHITEBOARD.rotY} {...events}>
      <group name="whiteboard-hinge" ref={hinge} position-z={-0.018}>
        <mesh name="whiteboard-front" material={m.whiteboard} position-z={0.018}>
          <planeGeometry args={[w, h]} />
        </mesh>
        <mesh name="whiteboard-back" material={m.whiteboardBack} rotation-x={Math.PI} position-z={-0.018}>
          <planeGeometry args={[w, h]} />
        </mesh>
        <RoundedBox args={[w + 0.06, h + 0.06, 0.03]} radius={0.01} smoothness={2} material={m.alu} castShadow />
      </group>
      {/* Mobile stand: two posts on castered feet */}
      {[-1, 1].map((sx) => (
        <group key={sx} position-x={sx * x}>
          <mesh position={[0, 0, -0.018]} rotation-z={Math.PI / 2} material={m.plastic} castShadow>
            <cylinderGeometry args={[0.049, 0.049, 0.10, 24]} />
          </mesh>
          <mesh position={[sx * 0.055, 0, -0.018]} rotation-z={Math.PI / 2} material={m.alu}>
            <cylinderGeometry args={[0.028, 0.028, 0.012, 20]} />
          </mesh>
          <mesh position-y={post.y} material={m.alu} castShadow>
            <boxGeometry args={post.size} />
          </mesh>
          <mesh position-y={foot.y} material={m.alu} castShadow>
            <boxGeometry args={foot.size} />
          </mesh>
          {caster.offsets.map((z) => (
            <mesh key={z} position={[0, caster.y, z]} rotation-z={Math.PI / 2} material={m.plastic}>
              <cylinderGeometry args={[caster.r, caster.r, caster.axle, 12]} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, -h / 2 - 0.07, 0.005]} material={m.alu} castShadow>
        <boxGeometry args={[x * 2, 0.035, 0.037]} />
      </mesh>
      <mesh name="whiteboard-fixed-tray" position={[0, -h / 2 - 0.04, 0.07]} material={m.alu} castShadow>
        <boxGeometry args={[w * 0.6, 0.02, 0.08]} />
      </mesh>
      <group name="whiteboard-eraser" ref={eraser} position={[BOARD_ERASER_X, WHITEBOARD_MARKER_Y, WHITEBOARD_MARKER_DEPTH]}>
        <RoundedBox args={[0.14, 0.028, 0.054]} radius={0.007} smoothness={2} material={m.plastic} />
        <RoundedBox args={[0.128, 0.025, 0.046]} radius={0.009} smoothness={2} position-y={0.018}>
          <meshStandardMaterial color="#c99158" roughness={0.8} />
        </RoundedBox>
      </group>
      {BOARD_MARKERS.map(({ ink, x: markerX }, i) => (
        <group key={ink} ref={(mesh) => { markers.current[i] = mesh; }} position={[markerX, WHITEBOARD_MARKER_Y, WHITEBOARD_MARKER_DEPTH]} rotation-z={Math.PI / 2}>
          <mesh>
            <cylinderGeometry args={[0.009, 0.009, 0.095, 12]} />
            <meshStandardMaterial color="#e8e8e2" roughness={0.4} />
          </mesh>
          <mesh position-y={0.058}>
            <cylinderGeometry args={[0.010, 0.010, 0.030, 12]} />
            <meshStandardMaterial color={BOARD_INKS[ink].stroke} roughness={0.4} />
          </mesh>
          <mesh position-y={-0.037}>
            <cylinderGeometry args={[0.0091, 0.0091, 0.01, 12]} />
            <meshStandardMaterial color={BOARD_INKS[ink].stroke} roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Leather lounge chair and floor lamp in the front-right corner. */
function Lounge({ m }: { m: Mats }) {
  return (
    <group>
      <DecorativeDuck model="unicorn" />
      <RoundedBox args={[0.9, 0.22, 0.82]} radius={0.08} smoothness={4} position={[0, 0.32, 0]} material={m.leather} castShadow receiveShadow />
      <RoundedBox args={[0.9, 0.55, 0.18]} radius={0.08} smoothness={4} position={[0, 0.62, -0.34]} rotation-x={-0.18} material={m.leather} castShadow />
      {[-0.43, 0.43].map((x) => (
        <RoundedBox key={x} args={[0.12, 0.3, 0.78]} radius={0.05} smoothness={3} position={[x, 0.45, 0]} material={m.leather} castShadow />
      ))}
      {[-1, 1].flatMap((sz) => [-1, 1].map((sx) => [sx * LOUNGE_LEG.x, sz * LOUNGE_LEG.z])).map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, LOUNGE_LEG.y, z]} material={m.walnut} castShadow>
          <cylinderGeometry args={[LOUNGE_LEG.top, LOUNGE_LEG.bottom, LOUNGE_LEG.height, 8]} />
        </mesh>
      ))}
    </group>
  );
}

function Plant({ m }: { m: Mats }) {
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
    <group>
      <mesh position={[0, 0.22, 0]} material={m.ceramic} castShadow receiveShadow>
        <cylinderGeometry args={[0.17, 0.13, 0.44, 32]} />
      </mesh>
      <instancedMesh ref={ref} args={[undefined, undefined, n]} material={m.leaf} castShadow>
        <sphereGeometry args={[1, 10, 8]} />
      </instancedMesh>
    </group>
  );
}

/** Framed key art of two games on the side walls: tilt a little when touched. */
function Posters({ reduced }: { reduced: boolean }) {
  const items = useMemo(() => {
    const loader = new THREE.TextureLoader();
    return POSTERS.map((p) => {
      const src = selectedProjectImages[p.url]?.src;
      const map = src ? loader.load(sizedSrc(src, 640)) : null;
      if (map) {
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
      }
      return { p, mat: new THREE.MeshStandardMaterial({ map, color: map ? "#fff" : "#222", roughness: 0.55, envMapIntensity: 0.5 }) };
    });
  }, []);
  useEffect(() => () => items.forEach(({ mat }) => (mat.map?.dispose(), mat.dispose())), [items]);
  const frame = useMemo(() => new THREE.MeshStandardMaterial({ color: "#121214", roughness: 0.4, metalness: 0.3 }), []);
  useEffect(() => () => frame.dispose(), [frame]);
  return (
    <>
      {items.map(({ p, mat }) => {
        const h = (p.w * 9) / 16;
        return (
          <group key={p.id} position={p.pos} rotation-y={p.rotY}>
            {/* Hangs from a nail: the pivot is the top edge. */}
            <Reactive kind="tilt" reduced={reduced} position-y={h / 2 + 0.04}>
              <group position-y={-h / 2 - 0.04}>
                <mesh position-z={0.012} material={frame} castShadow>
                  <boxGeometry args={[p.w + 0.07, h + 0.07, 0.024]} />
                </mesh>
                <mesh position-z={0.0245} material={mat}>
                  <planeGeometry args={[p.w, h]} />
                </mesh>
              </group>
            </Reactive>
          </group>
        );
      })}
    </>
  );
}
