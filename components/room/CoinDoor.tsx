"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { roomAudio } from "./audioManager";
import { COIN_LIMIT, MOUTH, RADIUS, THICKNESS } from "./coinDrop";
import { useRoom } from "./roomStore";
import { ARCADE, arcadeToWorld, dockPx } from "./stations";

const environment = process.env.NEXT_PUBLIC_VERCEL_ENV;
export const coinDoorEnabled = !environment || environment === "development" || environment === "production" ||
  (environment === "preview" && (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF === "staging" ||
    (typeof window !== "undefined" && window.location.hostname === "dotanv-git-staging-dotanvgs-projects.vercel.app")));
const BUTTON_Y = 0.507;
const BUTTON_Z = 0.373;

function legend() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext("2d")!;
  const lens = ctx.createRadialGradient(256, 180, 20, 256, 180, 320);
  lens.addColorStop(0, "#ff3828");
  lens.addColorStop(0.75, "#ed0818");
  lens.addColorStop(1, "#840819");
  ctx.fillStyle = lens;
  ctx.fillRect(0, 0, 512, 384);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.font = "900 222px Arial";
  ctx.fillText("25¢", 256, 192);
  ctx.font = "900 68px Arial";
  ctx.fillText("INSERT COIN", 256, 286, 450);
  ctx.font = "bold 52px Arial";
  ctx.fillText("TO PLAY", 256, 350);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function Steel({ size, at, color = "#25262d", radius = 0.005 }: {
  size: [number, number, number]; at: [number, number, number]; color?: string; radius?: number;
}) {
  return (
    <RoundedBox args={size} position={at} radius={radius} smoothness={2} castShadow receiveShadow>
      <meshStandardMaterial color={color} metalness={0.36} roughness={0.46} />
    </RoundedBox>
  );
}

export function CoinDoor() {
  const button = useRef<THREE.Group>(null);
  const label = useMemo(legend, []);
  useEffect(() => () => label.dispose(), [label]);
  useFrame(() => {
    const remaining = useRoom.getState().coins.pressTime;
    if (button.current) button.current.position.z = BUTTON_Z - 0.013 * Math.min(1, remaining / 0.11);
  });
  return (
    <group>
      {/* Local spill under the overhanging deck, kept off neighbouring stations. */}
      <pointLight position={[-0.16, 0.55, 0.83]} color="#ceddff" intensity={2.25} distance={1.05} />
      <Steel size={[0.355, 0.53, 0.019]} at={[0, 0.41, 0.304]} color="#101116" radius={0.009} />
      <Steel size={[0.342, 0.517, 0.016]} at={[0, 0.41, 0.313]} color="#42454c" radius={0.008} />
      <Steel size={[0.316, 0.491, 0.008]} at={[0, 0.41, 0.32]} color="#08090c" />
      <Steel size={[0.307, 0.482, 0.008]} at={[0, 0.41, 0.322]} color="#24262b" />
      {[-0.128, 0.128].flatMap(x => [0.197, 0.623].map(y => (
        <group key={x + ":" + y} position={[x, y, 0.326]}>
          <mesh rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.011, 0.014, 0.002, 16]} />
            <meshStandardMaterial color="#09090b" />
          </mesh>
          <mesh rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.006, 0.008, 0.005, 8]} />
            <meshStandardMaterial color="#686972" metalness={0.7} roughness={0.36} />
          </mesh>
          <Steel size={[0.009, 0.002, 0.001]} at={[0, 0, 0.0026]} color="#050505" />
        </group>
      )))}
      <Steel size={[0.196, 0.208, 0.026]} at={[0, 0.524, 0.336]} radius={0.012} color="#08090d" />
      <Steel size={[0.122, 0.021, 0.006]} at={[0, 0.605, 0.351]} color="#656671" />
      <Steel size={[0.107, 0.008, 0.004]} at={[0, 0.605, 0.354]} color="#030306" />
      <group ref={button} name="coin-return" position={[0, BUTTON_Y, BUTTON_Z]}>
        <RoundedBox args={[0.166, 0.134, 0.043]} radius={0.013} smoothness={3} castShadow>
          <meshPhysicalMaterial transparent opacity={0.91} color="#ff0611" emissive="#ba0012" roughness={0.19} clearcoat={1} />
        </RoundedBox>
        <mesh position-z={0.022}>
          <planeGeometry args={[0.14, 0.105]} />
          <meshBasicMaterial map={label} toneMapped={false} />
        </mesh>
      </group>
      {/* Deep open throat with a projecting sloped collection lip. */}
      <group name="coin-mouth" position={[0, MOUTH.y, MOUTH.z]}>
        <Steel size={[0.188, 0.142, 0.014]} at={[0, 0.012, -0.06]} color="#040406" />
        {[-1, 1].map(side => (
          <Steel key={side} size={[0.019, 0.136, 0.064]} at={[side * 0.082, 0.012, -0.029]} color="#303139" />
        ))}
        <Steel size={[0.18, 0.024, 0.064]} at={[0, 0.07, -0.029]} color="#3c3c45" />
        <group rotation-x={0.18}>
          <Steel size={[0.183, 0.025, 0.073]} at={[0, -0.043, -0.026]} color="#3b3d43" />
        </group>
      </group>
    </group>
  );
}

const face = arcadeToWorld([0, BUTTON_Y, BUTTON_Z + 0.022]);
const edge = arcadeToWorld([0.083, BUTTON_Y, BUTTON_Z + 0.022]);

export function CoinPile({ target, cabinetBottom, desktop, reduced, minimal }: {
  target: RefObject<HTMLButtonElement | null>; cabinetBottom: RefObject<HTMLButtonElement | null>; desktop: boolean; reduced: boolean; minimal: boolean;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const drop = useRoom(s => s.coins);
  const resumed = useRef(false);
  useEffect(() => {
    const invalidateClock = () => { resumed.current = true; };
    document.addEventListener("visibilitychange", invalidateClock);
    return () => document.removeEventListener("visibilitychange", invalidateClock);
  }, []);
  const firstEmission = useRef<{ drop: typeof drop; y: number; z: number; press: number } | null>(null);
  const pose = useMemo(() => new THREE.Object3D(), []);
  const point = useMemo(() => new THREE.Vector3(), []);
  const corners = useMemo(() => [0.9, 1.13].map(top =>
    [[-0.29, top], [0.29, top], [0.29, 0.06], [-0.29, 0.06]].map(([x, y]) => arcadeToWorld([x, y, 0.305]))), []);
  // An InstancedMesh initially draws its entire capacity. Restore sleeping
  // transforms on the first frame too, including a full pile on context retry.
  useLayoutEffect(() => { if (mesh.current) mesh.current.count = 0; }, [drop]);
  const rim = useMemo(() => {
    const h = THICKNESS / 2;
    return [[0, -h], [0.91, -h], [1, -h * 0.7], [1, h * 0.7], [0.94, h], [0.84, h], [0.8, h * 0.65], [0, h * 0.65]]
      .map(([r, y]) => new THREE.Vector2(r * RADIUS, y));
  }, []);

  useEffect(() => {
    if (process.env.MINI_DEBUG !== "1") return;
    const w = window as Window & { __roomCoins?: () => unknown };
    w.__roomCoins = () => ({
      pending: drop.pending, active: drop.active.size, count: mesh.current?.count,
      first: drop.coins[0], press: drop.pressTime, reduced, minimal, firstEmission: firstEmission.current?.drop === drop ? { y: firstEmission.current.y, z: firstEmission.current.z, press: firstEmission.current.press } : null,
    });
    return () => { delete w.__roomCoins; };
  }, [drop, reduced, minimal]);

  useFrame(({ camera, size }, dt) => {
    const panel = cabinetBottom.current;
    if (panel) {
      camera.updateMatrixWorld();
      // Short landscape frames crop the coin door, so use the visible apron
      // under the picker as the same cabinet-bottom affordance.
      const points = corners[size.height < 500 ? 1 : 0].map(corner => {
        point.set(...corner).project(camera);
        return { x: (1 + point.x) * size.width / 2, y: (1 - point.y) * size.height / 2 };
      });
      const left = Math.min(...points.map(p => p.x)), top = Math.min(...points.map(p => p.y));
      const right = Math.max(...points.map(p => p.x));
      const dockTop = size.height - dockPx(size.height);
      const bottom = Math.min(dockTop, Math.max(...points.map(p => p.y)));
      // Desktop framing can put the entire coin-door polygon behind the dock.
      // In that case the visible apron above the dock is the click/drag affordance.
      const cropped = desktop && bottom - top < 56;
      const hitTop = cropped ? dockTop - 76 : top;
      const hitLeft = cropped ? Math.max(0, left) : left;
      const hitRight = cropped ? Math.min(size.width, right) : right;
      const hitBottom = cropped ? dockTop : bottom;
      panel.style.left = hitLeft + "px";
      panel.style.top = hitTop + "px";
      panel.style.width = Math.max(1, hitRight - hitLeft) + "px";
      panel.style.height = Math.max(1, hitBottom - hitTop) + "px";
      panel.style.clipPath = cropped ? "none" : "polygon(" + points.map(p => (p.x - left) + "px " + (p.y - top) + "px").join(",") + ")";
      panel.hidden = false;
    }
    const el = target.current;
    if (el) {
      camera.updateMatrixWorld();
      point.set(...face).project(camera);
      const x = (1 + point.x) * size.width / 2;
      const y = (1 - point.y) * size.height / 2;
      const width = (1 + point.set(...edge).project(camera).x) * size.width - 2 * x;
      const w = Math.max(44, width);
      const h = Math.max(44, width * 0.8);
      el.style.left = x - w / 2 + "px";
      el.style.top = y - h / 2 + "px";
      el.style.width = w + "px";
      el.style.height = h + "px";
      if (el.hidden) {
        el.hidden = false;
        el.focus({ preventScroll: true });
      }
    }
    const instances = mesh.current;
    if (!instances) return;
    const write = (i: number) => {
      const c = drop.coins[i];
      pose.position.set(c.x, c.y, c.z);
      pose.rotation.set(c.tilt, c.yaw, 0, "YXZ");
      pose.updateMatrix();
      instances.setMatrixAt(i, pose.matrix);
    };
    if (instances.count !== drop.coins.length) {
      drop.coins.forEach((_, i) => write(i));
      instances.count = drop.coins.length;
      instances.instanceMatrix.needsUpdate = true;
    }
    if (!drop.pending && !drop.active.size && !drop.pressTime) return;
    if (document.hidden) return;
    const resetClock = resumed.current;
    resumed.current = false;
    if (drop.advance(dt, reduced, write, process.env.MINI_DEBUG === "1" ? (y, z, press) => { firstEmission.current = { drop, y, z, press }; } : undefined, resetClock)) roomAudio.cabinet("coin");
    instances.count = drop.coins.length;
    instances.instanceMatrix.needsUpdate = true;
    if (!drop.active.size && !drop.pending && useRoom.getState().settledCoins !== instances.count) {
      useRoom.setState({ settledCoins: instances.count });
    }
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, COIN_LIMIT]} position={ARCADE.pos} rotation-y={ARCADE.rotY}
      frustumCulled={false} castShadow={!minimal} receiveShadow raycast={() => undefined}>
      <latheGeometry args={[rim, minimal ? 8 : 16]} />
      <meshStandardMaterial color="#ffca57" metalness={0.56} roughness={0.35} />
    </instancedMesh>
  );
}
