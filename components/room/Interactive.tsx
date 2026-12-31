"use client";

// The room's touchable layer (STEVE-SPEC): grabbable props, pendant lamps that swing and can
// be torn down, station outline glows, and small reactions on the big furniture.
// Everything here sleeps when untouched: a useFrame that finds nothing awake returns at once.

import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, useThree, type ThreeElements, type ThreeEvent } from "@react-three/fiber";
import { Coffee } from "./coffee";
import * as THREE from "three";
import { blockRestingProp, body, dragSupportHeight, nudge, ROOM, rope, ropeLength, stepBody, stepRope, swing, tearCheck, tearState, TEAR_AT, type Body, type Contact, type RestingPropSources, type Rope, type V3 } from "./physics";
import { CABINET_HALF, CABINET_PROFILE, CABINET_SIDE, COLLIDERS, KEEP_OUT, LAMPS, MUG_COASTER, MUG_BODY, MUG_HANDLE, MUG_LINER, PROPS, type PropDef } from "./layout";
import { ARCADE, SURFACES, WHITEBOARD, deskRimPose, type StationId } from "./stations";
import { claimPointer, clickSuppressed, releaseClaim, suppressClick, useRoom } from "./roomStore";
import { glowSprite } from "./textures";
import { spotlightStep } from "./spotlight";
import { roomAudio } from "./audioManager";
import { setRoomCursor as setCursor } from "./roomCursor";
import { lavaWax, stepWax } from "./lava";
import { waxMaterial, updateWaxMaterial } from "./waxMaterial";
import { RoomRubik, RubikRoomConfetti, RubikRoomTrail } from "./RoomRubik";
import { addCirclePoint, circleGesture, circleSpinVelocity, type CirclePoint } from "./rubikGesture";
import { BasketballHoop } from "./BasketballHoop";
import { HOOP, collideRim, trackHoopPass, type HoopPass, type HoopScore } from "./basketballHoopPhysics";

/** Live objects render on layer 1: lit, pickable and shadowed, but left out of the contact shadows baked once at load. */
export const LIVE_LAYER = 1;
function useLiveLayer(ref: React.RefObject<THREE.Object3D | null>) {
  useLayoutEffect(() => {
    ref.current?.traverse((o) => o.layers.set(LIVE_LAYER));
  });
}

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const e1 = new THREE.Euler();
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

type DragHandlers = {
  /** The pointer moved past the tap threshold: this is a drag. */
  start: (touch: boolean) => void;
  move: (point: THREE.Vector3, onSupport: boolean) => void;
  pointerSample?: (x: number, y: number, t: number) => void;
  /** Lowest possible height of the originally grabbed point, for loose props only. */
  supportHeight?: () => number;
  lockToSupport?: () => boolean;
  onCleanup?: () => void;
  end: (tap: boolean) => void;
};

/**
 * Pointer drag on a plane facing the camera through the grabbed point. A press that
 * barely moves is a tap (on touch a slightly bigger slop, so it never fights a swipe).
 * If a prop's target reaches its support height, follow the ray along that plane instead.
 */
function useDrag() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  return (e: ThreeEvent<PointerEvent>, h: DragHandlers) => {
    e.stopPropagation();
    if (e.pointerType === "mouse" ? e.button !== 0 : !e.isPrimary) return;
    const touch = e.pointerType !== "mouse";
    const id = e.pointerId;
    const x0 = e.nativeEvent.clientX;
    const y0 = e.nativeEvent.clientY;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), e.point);
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const supportHit = new THREE.Vector3();
    const support = new THREE.Plane(UP, 0);
    let dragging = false;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      // A slow browser can deliver an entire section of the circle as a single
      // PointerEvent. Read its real intermediate samples for gesture recognition;
      // the physical drag still projects only the newest pointer position.
      const samples = h.pointerSample ? ev.getCoalescedEvents?.() : undefined;
      if (!dragging) {
        const pastSlop = (p: PointerEvent) => Math.hypot(p.clientX - x0, p.clientY - y0) >= (touch ? 10 : 4);
        if (!pastSlop(ev) && !samples?.some(pastSlop)) return;
        dragging = true;
        h.start(touch);
      }
      if (samples) {
        for (const sample of samples) h.pointerSample?.(sample.clientX, sample.clientY, sample.timeStamp);
      }
      const last = samples?.at(-1);
      // Use the dispatch event on browsers without coalesced events and avoid
      // replaying it if the browser already included the same final coordinates.
      if (!last || last.clientX !== ev.clientX || last.clientY !== ev.clientY) {
        h.pointerSample?.(ev.clientX, ev.clientY, ev.timeStamp);
      }
      const r = gl.domElement.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (!ray.ray.intersectPlane(plane, hit)) return;
      const supportHeight = h.supportHeight?.();
      if (supportHeight !== undefined && (hit.y < supportHeight || h.lockToSupport?.())) {
        // Match the two projections at the support boundary and keep the original grab offset.
        support.constant = -supportHeight;
        if (ray.ray.intersectPlane(support, supportHit)) {
          h.move(supportHit, true);
          return;
        }
      }
      h.move(hit, false);
    };
    let finished = false;
    const cleanup = () => {
      if (finished) return false;
      finished = true;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      releaseClaim(id);
      h.onCleanup?.();
      return true;
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      cleanup();
      if (dragging) suppressClick();
      if (dragging || ev.type !== "pointercancel") h.end(!dragging);
    };
    const cancel = () => {
      if (!cleanup()) return;
      if (dragging) {
        suppressClick();
        h.end(false);
      }
    };
    claimPointer(id, cancel);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return cancel;
  };
}

/** Runs `fn` whenever the reset control is pressed (not on mount). */
function useOnReset(fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let last = useRoom.getState().resetAt;
    return useRoom.subscribe((s) => {
      if (s.resetAt !== last) {
        last = s.resetAt;
        ref.current();
      }
    });
  }, []);
}

// ---------------------------------------------------------------------------
// Grabbable props (tier B)

function looseBodyTarget(pt: THREE.Vector3, offset: V3, r: number, onFloor: boolean): V3 {
  const x = pt.x + offset[0];
  const z = pt.z + offset[2];
  return onFloor
    ? [THREE.MathUtils.clamp(x, ROOM.minX + r, ROOM.maxX - r), r, THREE.MathUtils.clamp(z, ROOM.minZ + r, ROOM.maxZ - r)]
    : [x, Math.max(r, pt.y + offset[1]), z];
}

type PropSim = {
  def: PropDef;
  body: Body;
  q: THREE.Quaternion;
  home: THREE.Quaternion;
  spin: THREE.Vector3;
  target: V3;
  offset: V3;
  dragHeight: number;
  back: { t: number; p: V3; q: THREE.Quaternion } | null;
  contact: Contact;
  changed: boolean;
  /** In the air from a tap: its own hop and wobble are a reaction, not a change. */
  hop: boolean;
  circle: CirclePoint[];
  circleFired: boolean;
  circleAt: number;
};

function heldContacts(b: Body, before: V3 | undefined, sources: RestingPropSources) {
  if (!before) return;
  for (const read of sources) {
    for (const obstacle of read()) if (obstacle !== b) blockRestingProp(b, obstacle, before, COLLIDERS);
  }
}

export function GrabProps({ reduced, mats, looseContacts }: { reduced: boolean; mats: PropMats; looseContacts: RestingPropSources }) {
  const group = useRef<THREE.Group>(null);
  useLiveLayer(group);
  const refs = useRef<(THREE.Group | null)[]>([]);
  const coffee = useMemo(() => new Coffee(), []);
  const surface = useRef<THREE.Mesh>(null);
  const stream = useRef<THREE.InstancedMesh>(null);
  const basketCamera = useThree((state) => state.camera);
  const basketScore = useRef<HoopScore>({ total: 0 });
  const basketPass = useRef<HoopPass>({ entered: false });
  const beforeBasketStep = useRef<V3>([0, 0, 0]);
  const sims = useMemo<PropSim[]>(
    () =>
      PROPS.map((def) => {
        const home = new THREE.Quaternion().setFromAxisAngle(UP, def.yaw);
        return { def, body: body(def.home, def.r, def.kind === "ball" ? "basketball" : "default"), q: home.clone(), home, spin: new THREE.Vector3(), target: [...def.home], offset: [0, 0, 0], dragHeight: def.r, back: null, changed: false, hop: false, circle: [], circleFired: false, circleAt: 0, contact: (surface, speed) => roomAudio.impact(def.id, def.kind, surface, speed) };
      }),
    [],
  );
  useEffect(() => {
    const read = () => sims.filter(s => !s.back && s.body.asleep && !s.body.held).map(s => s.body);
    looseContacts.add(read);
    return () => { looseContacts.delete(read); };
  }, [looseContacts, sims]);
  const drag = useDrag();
  const setChanged = useRoom((s) => s.setChanged);
  const setDragging = useRoom((s) => s.setDragging);

  useOnReset(() => {
    coffee.reset();
    basketScore.current.total = 0;
    basketPass.current.entered = false;
    for (const s of sims) {
      if (!s.changed && s.body.asleep) continue;
      s.body.held = false;
      s.hop = false;
      s.back = { t: 0, p: [...s.body.p], q: s.q.clone() };
    }
  });

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 20);
    for (const [i, s] of sims.entries()) {
      const b = s.body;
      if (b.asleep && !b.held && !s.back) continue;
      if (s.back) {
        // Reset: glide home on a small arc.
        s.back.t = Math.min(1, s.back.t + dt / (reduced ? 0.01 : 0.7));
        const k = ease(s.back.t);
        for (let a = 0; a < 3; a++) b.p[a] = s.back.p[a] + (s.def.home[a] - s.back.p[a]) * k;
        b.p[1] += Math.sin(Math.PI * k) * 0.08;
        s.q.slerpQuaternions(s.back.q, s.home, k);
        if (s.back.t >= 1) {
          s.back = null;
          b.p = [...s.def.home];
          b.v = [0, 0, 0];
          b.asleep = true;
          s.q.copy(s.home);
        }
      } else {
        const steps = Math.ceil(dt / (1 / 240));
        for (let n = 0; n < steps; n++) {
          const before: V3 | undefined = b.held ? [...b.p] : undefined;
          const basketball = s.def.kind === "ball";
          const ballBefore = beforeBasketStep.current;
          if (basketball) {
            ballBefore[0] = b.p[0]; ballBefore[1] = b.p[1]; ballBefore[2] = b.p[2];
          }
          stepBody(b, dt / steps, COLLIDERS, KEEP_OUT, b.held ? s.target : undefined, s.contact);
          heldContacts(b, before, looseContacts);
          if (basketball) {
            const hit = collideRim(b);
            if (trackHoopPass(basketPass.current, ballBefore, b.p, b.r, b.held, hit)) basketScore.current.total++;
          }
        }
        orient(s, dt);
      }
      const g = refs.current[i];
      if (g) {
        g.position.set(...b.p);
        g.quaternion.copy(s.q);
      }
      // A tap's hop rises about 6 cm and wobbles; until it lands, only a sideways move counts.
      // Otherwise Reset blinks on at the top of every tap, and stays on when frames run slow.
      if (s.hop && b.asleep) s.hop = false;
      const rise = s.hop ? 0 : b.p[1] - s.def.home[1];
      const moved = (s.def.kind === "mug" && coffee.spilled) || Math.hypot(b.p[0] - s.def.home[0], rise, b.p[2] - s.def.home[2]) > 0.05 || (!s.hop && s.q.angleTo(s.home) > 0.2);
      if (moved !== s.changed) {
        s.changed = moved;
        setChanged(s.def.id, moved);
      }
    }
    if (surface.current && stream.current) {
      const mug = surface.current.parent!;
      const sim = sims.find(s => s.def.kind === "mug")!;
      coffee.update(surface.current, stream.current, mug, dt, !!sim.back || sim.hop);
    }
  });

  return (
    <group ref={group}>
      {sims.map((s, i) => (
        <group
          key={s.def.id}
          name={s.def.id}
          ref={(g) => {
            refs.current[i] = g;
          }}
          position={s.def.home}
          quaternion={s.home}
          onPointerOver={(e) => {
            e.stopPropagation();
            setCursor("grab");
          }}
          onPointerOut={() => setCursor("")}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (s.def.kind === "cube" && useRoom.getState().rubikMagic) {
              suppressClick();
              e.stopPropagation();
              return;
            }
            if (s.def.kind === "cube") suppressClick();
            return drag(e, {
              start: () => {
                s.circle = [[e.nativeEvent.clientX, e.nativeEvent.clientY]];
                s.circleFired = false;
                s.circleAt = e.nativeEvent.timeStamp;
                if (s.def.kind === "cube") useRoom.getState().setRubikGesture(true,0,performance.now());
                const b = s.body;
                s.back = null;
                s.hop = false;
                b.held = true;
                b.asleep = false;
                s.offset = [b.p[0] - e.point.x, b.p[1] - e.point.y, b.p[2] - e.point.z];
                s.target = [...b.p];
                // Keep the same projection off an edge while held; gravity resumes on release.
                s.dragHeight = dragSupportHeight(b.p, b.r, COLLIDERS);
                setDragging(true);
                setCursor("grabbing");
              },
              pointerSample: s.def.kind === "cube" ? (x,y,t) => {
                if (s.circleFired) return;
                const previous=s.circle.at(-1);
                addCirclePoint(s.circle,[x,y]);
                if (s.circle.at(-1)!==previous) {
                  const velocity=circleSpinVelocity(s.circle,t-s.circleAt);
                  s.circleAt=t;
                  useRoom.getState().setRubikGesture(true,velocity,performance.now());
                }
                if (circleGesture(s.circle)) {
                  s.circleFired = true;
                  useRoom.getState().startRubikMagic();
                }
              } : undefined,
              supportHeight: () => s.dragHeight - s.offset[1],
              move: (pt, onSupport) => {
                if (s.def.kind === "cube" && s.circleFired) return; // magic focuses on the last held position
                const x = pt.x + s.offset[0];
                const z = pt.z + s.offset[2];
                const r = s.def.r;
                s.target = onSupport
                  ? [THREE.MathUtils.clamp(x, ROOM.minX + r, ROOM.maxX - r), s.dragHeight, THREE.MathUtils.clamp(z, ROOM.minZ + r, ROOM.maxZ - r)]
                  : [x, Math.max(r, pt.y + s.offset[1]), z];
                // A portrait pan turns the screen-facing grab plane, so the same visual
                // aim might otherwise miss by a meter in depth. Near the basket only,
                // keep the projected aim exactly under the cursor, but ease depth onto
                // the backboard slice. Neither horizontal aim nor release is automated.
                if (s.def.kind === "ball" && !onSupport) {
                  const [hx, hy, hz] = HOOP.center;
                  const [tx, ty, tz] = s.target;
                  const cp = basketCamera.position;
                  const dz = tz - cp.z;
                  const rayDepth = Math.abs(dz) > 0.01 ? (hz - cp.z) / dz : -1;
                  if (rayDepth > 0.25 && rayDepth < 2.5) {
                    const shotX = cp.x + (tx - cp.x) * rayDepth;
                    const shotY = cp.y + (ty - cp.y) * rayDepth;
                    const weight = (1 - THREE.MathUtils.smoothstep(Math.abs(shotX - hx), 0.22, 0.53))
                      * THREE.MathUtils.smoothstep(shotY - hy, -0.17, -0.02)
                      * (1 - THREE.MathUtils.smoothstep(shotY - hy, 0.58, 0.95));
                    s.target = [THREE.MathUtils.lerp(tx, shotX, weight), THREE.MathUtils.lerp(ty, shotY, weight), THREE.MathUtils.lerp(tz, hz, weight)];
                  }
                }
              },
              end: (tap) => {
                const b = s.body;
                b.held = false;
                b.asleep = false;
                if (s.def.kind === "cube") useRoom.getState().setRubikGesture(false);
                if (tap && s.def.kind === "cube") {
                  // Claim both ends: the trailing native click must not select the desk under it.
                  suppressClick();
                  useRoom.getState().openRubik();
                  setCursor("");
                  return;
                }
                if (tap) {
                  // A tap is a small hop, never a move.
                  // Only a prop still at home: one already moved keeps its Reset steady through the hop.
                  s.hop = !s.changed;
                  b.v = [0, reduced ? 0.6 : 1.1, 0];
                  // A little wobble on landing, never a turn: a tap must not count as a change.
                  s.spin.set((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3);
                } else {
                  s.spin.set(b.v[2] * 6, (Math.random() - 0.5) * 6, -b.v[0] * 6);
                  setDragging(false);
                }
                setCursor("grab");
              },
            });
          }}
        >
          {s.def.kind === "mug" && (
            <mesh ref={surface} name="coffee" material={mats.coffee}>
              <circleGeometry args={[0.04, 32]} />
            </mesh>
          )}
          <PropMesh kind={s.def.kind} m={mats} reduced={reduced} />
        </group>
      ))}
      <instancedMesh ref={stream} name="coffee-drops" args={[undefined, mats.coffee, Coffee.limit]} frustumCulled={false} raycast={() => null}>
        <sphereGeometry args={[0.004, 6, 4]} />
      </instancedMesh>
      <BasketballHoop reduced={reduced} score={basketScore} />
      <RubikRoomTrail reduced={reduced} />
      <RubikRoomConfetti reduced={reduced} />
    </group>
  );
}

function orient(s: PropSim, dt: number) {
  const b = s.body;
  if (s.def.kind === "ball") {
    // Roll without slipping.
    const sp = Math.hypot(b.v[0], b.v[2]);
    if (sp > 1e-4) {
      v1.set(b.v[2], 0, -b.v[0]).normalize();
      s.q.premultiply(q1.setFromAxisAngle(v1, (sp * dt) / b.r));
    }
    return;
  }
  if (b.grounded || b.held) {
    // Settle upright, keeping the heading; held props lean with the motion.
    e1.setFromQuaternion(s.q, "YXZ");
    q1.setFromAxisAngle(UP, e1.y);
    if (b.held) {
      const lean = Math.min(0.5, Math.hypot(b.v[0], b.v[2]) * 0.08);
      if (lean > 1e-3) q1.premultiply(new THREE.Quaternion().setFromAxisAngle(v1.set(b.v[2], 0, -b.v[0]).normalize(), lean));
    }
    s.q.slerp(q1, 1 - Math.exp(-dt * 12));
    s.spin.multiplyScalar(Math.exp(-dt * 10));
  } else if (s.spin.lengthSq() > 1e-6) {
    const a = s.spin.length() * dt;
    s.q.premultiply(q1.setFromAxisAngle(v1.copy(s.spin).normalize(), a));
  }
}

export type PropMats = ReturnType<typeof usePropMats>;
export function usePropMats() {
  const mats = useMemo(() => {
    // Continuous channels and pebble relief are baked in sphere space, so neither wraps visibly at the UV seam.
    const ball = document.createElement("canvas");
    ball.width = 512;
    ball.height = 256;
    const b = ball.getContext("2d")!;
    const img = b.createImageData(512, 256);
    const relief = document.createElement("canvas");
    relief.width = ball.width;
    relief.height = ball.height;
    const reliefCtx = relief.getContext("2d")!;
    const bump = reliefCtx.createImageData(512, 256);
    const longitude = Array.from({ length: 512 }, (_, px) => {
      const angle = ((px + .5) / 512) * Math.PI * 2;
      return [-Math.cos(angle), Math.sin(angle)];
    });
    const pebbleAxis = (n: number) => {
      const t = n - Math.round(n);
      return t * t;
    };
    for (let py = 0; py < 256; py++) {
      const th = ((py + 0.5) / 256) * Math.PI;
      const sin = Math.sin(th);
      const y = Math.cos(th);
      for (let px = 0; px < 512; px++) {
        const x = longitude[px][0] * sin, z = longitude[px][1] * sin;
        const d = Math.min(Math.abs(y), Math.abs(x), Math.abs(Math.abs(x) - .53));
        const seam = Math.min(1, Math.max(0, (.022 - d) / .009));
        // Three intersecting grids give tiny rounded dimples; the bump texture keeps the leather matte and tactile.
        const mottling = Math.sin(x * 37 + y * 31) * Math.sin(z * 49 - x * 16);
        const pebble = Math.max(0, 1 - 2.6 * Math.min(
          pebbleAxis(x * 49) + pebbleAxis(y * 49),
          pebbleAxis(y * 51 + .37) + pebbleAxis(z * 51),
          pebbleAxis(z * 53 + .17) + pebbleAxis(x * 53 + .25),
        ));
        const grain = .87 + .11 * pebble + .04 * mottling;
        const o = (py * 512 + px) * 4;
        img.data[o] = 234 * grain * (1 - seam) + 33 * seam;
        img.data[o + 1] = 111 * grain * (1 - seam) + 22 * seam;
        img.data[o + 2] = 45 * grain * (1 - seam) + 16 * seam;
        img.data[o + 3] = 255;
        const height = (155 + pebble * 93) * (1 - seam) + seam * 34;
        bump.data[o] = bump.data[o + 1] = bump.data[o + 2] = height;
        bump.data[o + 3] = 255;
      }
    }
    b.putImageData(img, 0, 0);
    reliefCtx.putImageData(bump, 0, 0);
    const ballBump = new THREE.CanvasTexture(relief);
    const ballMap = new THREE.CanvasTexture(ball);
    ballMap.colorSpace = THREE.SRGBColorSpace;
    return {
      ceramic: new THREE.MeshStandardMaterial({ color: "#e9e3d8", roughness: 0.45 }),
      ceramicInside: new THREE.MeshStandardMaterial({ color: "#e9e3d8", roughness: 0.45, side: THREE.BackSide }),
      coffee: new THREE.MeshStandardMaterial({ color: "#352708", roughness: 0.42 }),
      can: new THREE.MeshStandardMaterial({ color: "#159d93", roughness: 0.3, metalness: 0.6 }),
      alu: new THREE.MeshStandardMaterial({ color: "#c9ccd1", roughness: 0.3, metalness: 1 }),
      ball: new THREE.MeshStandardMaterial({ map: ballMap, bumpMap: ballBump, bumpScale: .0018, roughness: .83 }),
      // Charcoal matte shell, darker controls; faint emissive keeps them legible in the dark room.
      pad: new THREE.MeshStandardMaterial({ color: "#7b879e", roughness: 0.72, emissive: "#39455d", emissiveIntensity: 0.14 }),
      padDark: new THREE.MeshStandardMaterial({ color: "#1b1d22", roughness: 0.6, emissive: "#30343c", emissiveIntensity: 0.25 }),
      btnY: new THREE.MeshStandardMaterial({ color: "#b8a04e", emissive: "#b8a04e", emissiveIntensity: 0.2, roughness: 0.4 }),
      btnB: new THREE.MeshStandardMaterial({ color: "#b0584f", emissive: "#b0584f", emissiveIntensity: 0.2, roughness: 0.4 }),
      btnA: new THREE.MeshStandardMaterial({ color: "#54905f", emissive: "#54905f", emissiveIntensity: 0.2, roughness: 0.4 }),
      btnX: new THREE.MeshStandardMaterial({ color: "#5272ad", emissive: "#5272ad", emissiveIntensity: 0.2, roughness: 0.4 }),
      lavaMetal: new THREE.MeshStandardMaterial({ color: "#32323c", metalness: 0.66, roughness: 0.28 }),
      lavaGlass: new THREE.MeshStandardMaterial({ color: "#ffc58f", emissive: "#be3914", emissiveIntensity: 0.46, transparent: true, opacity: 0.38, depthWrite: false, roughness: 0.27 }),
      duck: new THREE.MeshStandardMaterial({ color: "#ffd21f", roughness: 0.35 }),
      beak: new THREE.MeshStandardMaterial({ color: "#ff8a1f", roughness: 0.4 }),
      eye: new THREE.MeshStandardMaterial({ color: "#111", roughness: 0.2 }),
    };
  }, []);
  useEffect(
    () => () => {
      for (const m of Object.values(mats)) {
        m.map?.dispose();
        m.bumpMap?.dispose();
        m.dispose();
      }
    },
    [mats],
  );
  return mats;
}

/** Top-surface height of the controller shell ellipsoid (0.062 × 0.017 × 0.038) at (x, z). */
const padTop = (x: number, z: number) => 0.017 * Math.sqrt(Math.max(0, 1 - (x / 0.062) ** 2 - (z / 0.038) ** 2));

/** Animated wax in lamp-local coordinates, including while the prop is picked up. */
function LavaLamp({ m, reduced }: { m: PropMats; reduced: boolean }) {
  const wax = useMemo(lavaWax, []);
  const fluid = useMemo(() => waxMaterial(wax), [wax]);
  const probes = useRef<(THREE.Group | null)[]>([]);
  useEffect(() => () => fluid.dispose(), [fluid]);
  useFrame((_, dt) => {
    if (reduced) return;
    for (const [i, blob] of wax.entries()) {
      stepWax(blob, dt);
      probes.current[i]?.position.set(blob.x, blob.y, blob.z);
    }
    updateWaxMaterial(fluid, wax);
  });
  return (
    <group>
      <mesh position-y={-0.093} material={m.lavaMetal} castShadow>
        <cylinderGeometry args={[0.041, 0.058, 0.064, 20]} />
      </mesh>
      <mesh position-y={0.012} material={m.lavaGlass} renderOrder={2}>
        <cylinderGeometry args={[0.029, 0.044, 0.15, 20]} />
      </mesh>
      <mesh material={fluid} renderOrder={1} raycast={() => null}>
        <boxGeometry args={[0.090, 0.176, 0.090]} />
      </mesh>
      {wax.map((blob, i) => (
        <group key={i} name={`lava-wax-${i}`} ref={(node) => { probes.current[i] = node; }}
          position={[blob.x, blob.y, blob.z]} />
      ))}
      <mesh position-y={0.103} material={m.lavaMetal} castShadow>
        <cylinderGeometry args={[0.019, 0.031, 0.038, 20]} />
      </mesh>
      <pointLight name="lava-amber-light" position={[-0.023, -0.011, 0.07]} color="#ff9342" intensity={0.72} distance={0.80} decay={2} />
    </group>
  );
}

/** A shallow vinyl coaster stays put while the mug can still be grabbed. */
export function MugCoaster() {
  const grooves = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#151518";
    ctx.fillRect(0, 0, 128, 128);
    for (let r = 44; r < 63; r += 2) {
      ctx.beginPath();
      ctx.arc(64, 64, r, 0, Math.PI * 2);
      ctx.strokeStyle = r % 6 ? "#35353b" : "#474750";
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(64, 64, 42, 0, Math.PI * 2);
    ctx.fillStyle = "#365779";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(64, 64, 3, 0, Math.PI * 2);
    ctx.fillStyle = "#151518";
    ctx.fill();
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, []);
  useEffect(() => () => grooves.dispose(), [grooves]);
  const { position: [x, y, z], radius, height } = MUG_COASTER;
  return (
    <group name="mug-vinyl-coaster" position={[x, y, z]}>
      <mesh position-y={height / 2} receiveShadow>
        <cylinderGeometry args={[radius, radius, height, 32, 1]} />
        <meshStandardMaterial color="#151518" roughness={0.56} />
      </mesh>
      <mesh position-y={height + 0.0002} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[radius, 32]} />
        <meshStandardMaterial map={grooves} roughness={0.52} />
      </mesh>
    </group>
  );
}

function MugWordmark() {
  const material = useRef<THREE.MeshStandardMaterial>(null);
  useEffect(() => {
    const loader = new THREE.TextureLoader();
    let mounted = true;
    const map = loader.load("/images/experience/zota-mug-print.png", (texture) => {
      if (!mounted || !material.current) return;
      material.current.map = texture;
      material.current.needsUpdate = true;
      material.current.visible = true;
    });
    map.colorSpace = THREE.SRGBColorSpace;
    return () => { mounted = false; map.dispose(); };
  }, []);
  return (
    <mesh name="mug-zota-wordmark" raycast={() => null}>
      {/* Narrow cylinder decal follows the same taper as the ceramic. */}
      <cylinderGeometry args={[0.04079, 0.03985, 0.0235, 24, 1, true, -1.05, 2.1]} />
      <meshStandardMaterial ref={material} visible={false} alphaTest={0.45} roughness={0.45} />
    </mesh>
  );
}

/** Procedural props: centred on their collision sphere, base at -r. */
function PropMesh({ kind, m, reduced }: { kind: PropDef["kind"]; m: PropMats; reduced: boolean }) {
  switch (kind) {
    case "lava":
      return <LavaLamp m={m} reduced={reduced} />;
    case "mug":
      return (
        <group>
          <mesh material={m.ceramic} castShadow>
            <cylinderGeometry args={[MUG_BODY.top, MUG_BODY.bottom, MUG_BODY.height, 32, 1, true]} />
          </mesh>
          {/* The inset face runs from the rounded lip to the existing ceramic floor. */}
          <mesh name="mug-ceramic-liner" position-y={MUG_LINER.centerY} material={m.ceramicInside} raycast={() => null}>
            <cylinderGeometry args={[MUG_LINER.top, MUG_LINER.bottom, MUG_LINER.height, 32, 1, true]} />
          </mesh>
          <mesh position-y={0.05} rotation-x={-Math.PI / 2} material={m.ceramic}>
            <torusGeometry args={[0.0408, 0.0018, 8, 32]} />
          </mesh>
          <mesh position-y={-0.048} material={m.ceramic}>
            <cylinderGeometry args={[0.038, 0.038, 0.004, 24]} />
          </mesh>
          <mesh name="mug-ceramic-handle" position={MUG_HANDLE.center} rotation-z={-MUG_HANDLE.halfSweep} material={m.ceramic} castShadow>
            <torusGeometry args={[MUG_HANDLE.radius, MUG_HANDLE.tube, 10, 24, MUG_HANDLE.halfSweep * 2]} />
          </mesh>
          <MugWordmark />
        </group>
      );
    case "can":
      return (
        <group>
          <mesh material={m.can} castShadow>
            <cylinderGeometry args={[0.033, 0.033, 0.112, 24]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position-y={s * 0.058} material={m.alu}>
              <cylinderGeometry args={[s > 0 ? 0.028 : 0.031, s > 0 ? 0.031 : 0.028, 0.006, 24]} />
            </mesh>
          ))}
        </group>
      );
    case "cube":
      return <RoomRubik reduced={reduced} />;
    case "ball":
      return (
        <mesh material={m.ball} castShadow>
          <sphereGeometry args={[0.11, 32, 20]} />
        </mesh>
      );
    case "controller":
      return (
        <group position-y={-0.012} scale={1.2}>
          {/* Shell: flattened ellipsoid, face up (+y), grips toward the player (+z). */}
          <mesh scale={[0.062, 0.017, 0.038]} material={m.pad} castShadow>
            <sphereGeometry args={[1, 32, 16]} />
          </mesh>
          {[-1, 1].map((s) => (
            <group key={s} position={[s * 0.04, -0.006, 0.02]} rotation-y={s * 0.35}>
              {/* Tapered grip: wide at the shell, narrowing down and back to a rounded tip. */}
              <group rotation-x={1.9}>
                <mesh position-y={0.022} material={m.pad} castShadow>
                  <cylinderGeometry args={[0.014, 0.02, 0.044, 16]} />
                </mesh>
                <mesh position-y={0.044} material={m.pad} castShadow>
                  <sphereGeometry args={[0.014, 16, 10]} />
                </mesh>
              </group>
            </group>
          ))}
          {/* Thumbsticks: left upper, right lower; ridged cap via a raised rim + inner ring. */}
          {[[-0.032, -0.006], [0.016, 0.014]].map(([x, z]) => (
            <group key={x} position={[x, padTop(x, z), z]}>
              <mesh position-y={0.003} material={m.padDark}>
                <cylinderGeometry args={[0.006, 0.008, 0.006, 16]} />
              </mesh>
              <mesh position-y={0.0065} material={m.padDark}>
                <cylinderGeometry args={[0.0085, 0.0085, 0.002, 20]} />
              </mesh>
              {[0.0075, 0.0045].map((r) => (
                <mesh key={r} position-y={0.0077} rotation-x={Math.PI / 2} material={m.pad}>
                  <torusGeometry args={[r, 0.0009, 6, 20]} />
                </mesh>
              ))}
            </group>
          ))}
          {/* D-pad, lower left. */}
          {[0, Math.PI / 2].map((r) => (
            <mesh key={r} position={[-0.016, padTop(-0.016, 0.014) + 0.0008, 0.014]} rotation-y={r} material={m.padDark}>
              <boxGeometry args={[0.017, 0.003, 0.0055]} />
            </mesh>
          ))}
          {/* Face buttons, upper right: top / right / bottom / left. */}
          {([[0.032, -0.014, m.btnY], [0.04, -0.006, m.btnB], [0.032, 0.002, m.btnA], [0.024, -0.006, m.btnX]] as const).map(([x, z, mat]) => (
            <mesh key={`${x}${z}`} position={[x, padTop(x, z) + 0.0005, z]} material={mat}>
              <cylinderGeometry args={[0.0038, 0.0038, 0.004, 14]} />
            </mesh>
          ))}
          {/* Shoulder bumpers on the far edge. */}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.03, 0.004, -0.032]} rotation-y={-s * 0.25} material={m.padDark}>
              <boxGeometry args={[0.022, 0.006, 0.008]} />
            </mesh>
          ))}
        </group>
      );
    case "duck":
      return (
        <group position-y={-0.012}>
          <mesh scale={[1.25, 0.85, 1]} material={m.duck} castShadow>
            <sphereGeometry args={[0.045, 20, 14]} />
          </mesh>
          <mesh position={[0.03, 0.05, 0]} material={m.duck} castShadow>
            <sphereGeometry args={[0.026, 16, 12]} />
          </mesh>
          <mesh position={[0.058, 0.046, 0]} rotation-z={-Math.PI / 2} scale={[1, 1, 0.6]} material={m.beak}>
            <coneGeometry args={[0.012, 0.024, 10]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[0.045, 0.058, s * 0.014]} material={m.eye}>
              <sphereGeometry args={[0.004, 8, 6]} />
            </mesh>
          ))}
          <mesh position={[-0.055, 0.012, 0]} rotation-z={0.8} material={m.duck}>
            <coneGeometry args={[0.014, 0.03, 10]} />
          </mesh>
        </group>
      );
  }
}

// ---------------------------------------------------------------------------
// Pendant lamps (STEVE-SPEC §3)

const SEGMENTS = 6;
const SUB = 1 / 120;
const SHARDS = 22;
const WARM = "#ffcf96";

const cableMat = new THREE.Matrix4();
const cableScale = new THREE.Vector3();
/** Lays the cable's instanced segments along the rope's points. */
function drawCable(cable: THREE.InstancedMesh, r: Rope) {
  for (let k = 0; k < r.p.length - 1; k++) {
    const a = r.p[k];
    const b = r.p[k + 1];
    v1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = v1.length();
    q1.setFromUnitVectors(UP, len > 1e-6 ? v1.divideScalar(len) : UP);
    cableMat.compose(v2.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q1, cableScale.set(1, Math.max(len, 1e-4), 1));
    cable.setMatrixAt(k, cableMat);
  }
  cable.instanceMatrix.needsUpdate = true;
}

type Shard = { p: V3; v: V3; axis: THREE.Vector3; spin: number; angle: number; s: number };
type LampSim = {
  rope: Rope;
  acc: number;
  tear: ReturnType<typeof tearState>;
  grab: V3 | null;
  offset: V3;
  lastDist: number;
  pull: number;
  torn: boolean;
  fixture: Body | null;
  fixtureTarget?: V3;
  fq: THREE.Quaternion;
  glass: boolean;
  shards: Shard[] | null;
  shardT: number;
  power: number;
  flicker: number;
  shake: number;
  swingT: number;
  /** Reset: 0..1 while the cable lowers from the canopy (or a swinging lamp eases home), else null. */
  hang: number | null;
  /** Where a still-swinging lamp's points were when reset started. */
  from: V3[] | null;
  changed: boolean;
  hoverAt: number;
};

const lampSim = (i: number): LampSim => {
  const { anchor, length } = LAMPS[i];
  const r = rope(anchor, length, SEGMENTS);
  return {
    rope: r, acc: 0, tear: tearState(), grab: null, offset: [0, 0, 0], lastDist: length, pull: 0, torn: false, fixture: null,
    fq: new THREE.Quaternion(), glass: true, shards: null, shardT: 0, power: 1, flicker: 0, shake: 0, swingT: 0, hang: null, from: null, changed: false, hoverAt: 0,
  };
};

export function PendantLamps({ reduced, touch, spot, high, onTorn, looseContacts }: {
  looseContacts: RestingPropSources;
  reduced: boolean; touch: boolean; spot: StationId | null; high: boolean;
  onTorn: (station: StationId, torn: boolean) => void;
}) {
  const root = useRef<THREE.Group>(null);
  useLiveLayer(root);
  const sims = useMemo(() => LAMPS.map((_, i) => lampSim(i)), []);
  useEffect(() => {
    const read = () => sims.flatMap(({ fixture }) => fixture?.asleep && !fixture.held ? [fixture] : []);
    looseContacts.add(read);
    return () => { looseContacts.delete(read); };
  }, [looseContacts, sims]);
  const drag = useDrag();
  const cancelFixtureDrag = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancelFixtureDrag.current?.(), []);

  const setChanged = useRoom((s) => s.setChanged);
  const setDragging = useRoom((s) => s.setDragging);
  const camera = useThree((s) => s.camera);
  const tearAt = touch ? TEAR_AT.touch : TEAR_AT.mouse;
  const strength = useRef(LAMPS.map(() => 0));
  const dim = useRef(0);

  // One actual spot shared across the room, plus a cheap cone per fixture for the visible beam.
  const light = useRef<THREE.SpotLight>(null);
  const lightTarget = useMemo(() => new THREE.Object3D(), []);
  const coneDirection = useMemo(() => new THREE.Vector3(), []);
  const parts = useRef<{ fixture: THREE.Group | null; glass: THREE.Mesh | null; glow: THREE.Sprite | null; pool: THREE.Mesh | null; beam: THREE.Mesh | null; shards: THREE.InstancedMesh | null; cable: THREE.InstancedMesh | null }[]>(
    LAMPS.map(() => ({ fixture: null, glass: null, glow: null, pool: null, beam: null, shards: null, cable: null })),
  );
  const m = useMemo(() => {
    const shade = new THREE.LatheGeometry(
      [[0.012, 0], [0.02, -0.004], [0.06, -0.03], [0.1, -0.075], [0.125, -0.115], [0.128, -0.12]].map(([x, y]) => new THREE.Vector2(x, y)),
      40,
    );
    const shardGeo = new THREE.BufferGeometry();
    shardGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0.02, 0, -0.012, -0.01, 0.003, 0.014, -0.008, -0.002], 3));
    shardGeo.computeVertexNormals();
    const glow = glowSprite();
    return {
      shade,
      shardGeo,
      glow,
      beamGeo: new THREE.CylinderGeometry(0.57, 0.034, 1, 32, 1, true),
      beam: LAMPS.map(() => new THREE.ShaderMaterial({
        uniforms: { strength: { value: 0 }, tint: { value: new THREE.Color(WARM) } },
        vertexShader: `varying float t; varying vec3 viewNormal; varying vec3 viewPosition;
          void main() { t = position.y + 0.5; viewNormal = normalize(normalMatrix * normal);
            vec4 p = modelViewMatrix * vec4(position, 1.0); viewPosition = -p.xyz; gl_Position = projectionMatrix * p; }`,
        fragmentShader: `uniform float strength; uniform vec3 tint; varying float t; varying vec3 viewNormal; varying vec3 viewPosition;
          void main() { float angle = abs(dot(normalize(viewNormal), normalize(viewPosition)));
            float soft = smoothstep(0.04, 0.42, angle) * smoothstep(0.0, 0.10, t) * (1.0 - smoothstep(0.42, 1.0, t));
            gl_FragColor = vec4(tint, strength * soft * (0.28 - 0.12 * t)); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        side: THREE.DoubleSide, forceSinglePass: true,
      })),
      metal: new THREE.MeshStandardMaterial({ color: "#1b1b1e", roughness: 0.35, metalness: 0.85, side: THREE.DoubleSide }),
      brass: new THREE.MeshStandardMaterial({ color: "#b98a4b", roughness: 0.3, metalness: 1 }),
      cord: new THREE.MeshStandardMaterial({ color: "#121212", roughness: 0.8 }),
      // One material per lamp: each one's glass and bulb dim on its own.
      glass: LAMPS.map(() => new THREE.MeshStandardMaterial({ color: "#fff4e3", emissive: WARM, emissiveIntensity: 1.6, roughness: 0.15, transparent: true, opacity: 0.82 })),
      shard: LAMPS.map(() => new THREE.MeshStandardMaterial({ color: "#f4f8ff", roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.9, side: THREE.DoubleSide })),
      glowMat: LAMPS.map(() => new THREE.SpriteMaterial({ map: glow, color: WARM, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })),
      poolMat: LAMPS.map(() => new THREE.MeshBasicMaterial({ map: glow, color: WARM, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })),
    };
  }, []);
  useEffect(
    () => () => {
      m.shade.dispose();
      m.shardGeo.dispose();
      m.glow.dispose();
      m.beamGeo.dispose();
      for (const x of [...m.beam, m.metal, m.brass, m.cord, ...m.glass, ...m.shard, ...m.glowMat, ...m.poolMat]) x.dispose();
    },
    [m],
  );

  const tear = (s: LampSim) => {
    if (s.torn) return;
    s.torn = true;
    useRoom.getState().breakLamp(LAMPS[sims.indexOf(s)].id);
    roomAudio.breakage(LAMPS[sims.indexOf(s)].id, "snap");
    onTorn(LAMPS[sims.indexOf(s)].station, true);
    s.grab = null;
    s.rope.attached = false;
    s.rope.asleep = false;
    const r = s.rope;
    const last = r.p.length - 1;
    const f = r.p[last];
    const pv = r.prev[last];
    const dir = v1.set(f[0] - r.p[last - 1][0], f[1] - r.p[last - 1][1], f[2] - r.p[last - 1][2]).normalize();
    const c: V3 = [f[0] + dir.x * 0.1, f[1] + dir.y * 0.1, f[2] + dir.z * 0.1];
    const fb = body(c, 0.11);
    fb.asleep = false;
    fb.grounded = false;
    fb.v = [(f[0] - pv[0]) / SUB, (f[1] - pv[1]) / SUB, (f[2] - pv[2]) / SUB];
    s.fixture = fb;
    s.fq.setFromUnitVectors(DOWN, dir);
    s.flicker = 0.45;
    setDragging(false);
  };

  const shatter = (s: LampSim, at: THREE.Vector3) => {
    s.glass = false;
    useRoom.getState().breakLamp(LAMPS[sims.indexOf(s)].id);
    roomAudio.breakage(LAMPS[sims.indexOf(s)].id, "shatter");
    s.shardT = 0;
    s.shards = Array.from({ length: SHARDS }, () => {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.6 + Math.random() * 1.6;
      return {
        p: [at.x, Math.max(0.03, at.y), at.z] as V3,
        v: [Math.cos(a) * sp, 0.6 + Math.random() * 1.6, Math.sin(a) * sp] as V3,
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spin: (Math.random() - 0.5) * 30,
        angle: Math.random() * 6,
        s: 0.5 + Math.random() * 0.9,
      };
    });
  };

  useOnReset(() => {
    cancelFixtureDrag.current?.();
    cancelFixtureDrag.current = undefined;
    for (const [i, s] of sims.entries()) {
      if (!s.changed && !s.shards && s.rope.asleep) continue;
      const fresh = lampSim(i);
      if (s.torn) onTorn(LAMPS[i].station, false);
      fresh.hang = 0;
      if (s.torn) fresh.power = 0; // re-hung: the cable lowers from the canopy, the light fades in
      else {
        fresh.from = s.rope.p.map((p) => [...p] as V3); // still swinging: eases home from where it is
        fresh.power = s.power;
      }
      // Carried over so the frame loop reports the change back to "unchanged".
      fresh.changed = s.changed;
      // Shards fade out quickly rather than vanish.
      fresh.shards = s.shards;
      fresh.shardT = s.shards ? Math.max(s.shardT, 2.6) : 0;
      fresh.glass = true;
      sims[i] = fresh;
      parts.current[i].glass!.visible = true;
    }
  });

  const mat = useMemo(() => new THREE.Matrix4(), []);
  const lightPool = (i: number, delta: number) => {
    const fixture = parts.current[i].fixture;
    const pool = parts.current[i].pool;
    if (!fixture || !pool) return;
    const s = sims[i];
    const station = LAMPS[i].station;
    const active = !s.torn && spot === station;
    const k = strength.current[i] = s.torn ? 0 : spotlightStep(strength.current[i], active, delta, reduced);
    const [x, , z] = SURFACES[station].center;
    const [nx, , nz] = SURFACES[station].normal;
    pool.position.set(THREE.MathUtils.lerp(fixture.position.x, x + nx * 0.55, k), 0.004, THREE.MathUtils.lerp(fixture.position.z, z + nz * 0.55, k));
    pool.scale.set(1.7 - 0.86 * k, 1.7 - 0.69 * k, 1);
    m.poolMat[i].opacity = THREE.MathUtils.lerp(0.16 * (1 - 0.6 * dim.current), 0.55, k) * s.power;
    m.glass[i].emissiveIntensity = 0.05 + (1.6 + 1.2 * k) * s.power;
    m.glowMat[i].opacity = (0.55 + 0.35 * k) * s.power;
    const beam = parts.current[i].beam;
    if (!beam) return;
    beam.visible = !s.torn && k * s.power > 0.001;
    m.beam[i].uniforms.strength.value = beam.visible ? k * s.power : 0;
    if (!beam.visible) return;
    const [cx, cy, cz] = SURFACES[station].center;
    v1.copy(fixture.position);
    v1.y -= 0.15;
    // The cone's narrow end sits in the shade; its wider end lands just in front of the station.
    const end = v2.set(cx + nx * 0.09, cy + 0.08, cz + nz * 0.09);
    const length = coneDirection.subVectors(end, v1).length();
    beam.position.copy(v1).lerp(end, 0.5);
    beam.quaternion.setFromUnitVectors(UP, coneDirection.normalize());
    const width = station === "whiteboard" ? 1.22 : 1;
    beam.scale.set(width, length, width);
    if (active && light.current) {
      light.current.position.copy(v1);
      lightTarget.position.copy(end);
      light.current.angle = Math.atan2(0.59 * width, length);
      light.current.intensity = 22 * k * s.power;
    }
  };
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 20);
    const previousDim = dim.current;
    dim.current = spotlightStep(previousDim, spot !== null, delta, reduced);
    if (light.current) light.current.intensity = 0;
    for (const [i, s] of sims.entries()) {
      const r = s.rope;
      const part = parts.current[i];
      const busy = !r.asleep || s.grab || s.fixture?.asleep === false || s.shards || s.flicker > 0 || s.hang !== null || s.swingT > 0 || Math.abs(s.power - (s.torn ? 0 : 1)) > 0.001;
      if (!busy) {
        if (spot === LAMPS[i].station || strength.current[i] > 0 || dim.current !== previousDim) lightPool(i, delta);
        continue;
      }
      const L = ropeLength(r);
      if (s.hang !== null) {
        // Placed, not simulated: a cable unrolling from a point would fold into a zigzag.
        s.hang = Math.min(1, s.hang + dt / (reduced ? 0.01 : 0.7));
        const k = ease(s.hang);
        const a = r.anchor;
        for (let n = 0; n < r.p.length; n++) {
          const y = a[1] - n * (L / SEGMENTS) * (s.from ? 1 : Math.max(0.02, k));
          const from = s.from?.[n];
          r.p[n] = from ? [from[0] + (a[0] - from[0]) * k, from[1] + (y - from[1]) * k, from[2] + (a[2] - from[2]) * k] : [a[0], y, a[2]];
          r.prev[n] = [...r.p[n]];
        }
        r.asleep = true; // no simulation while placed
        if (s.hang >= 1) {
          s.hang = null;
          s.from = null;
        }
      }
      // Fixed sub-steps keep the verlet stable at any frame rate.
      s.acc = Math.min(s.acc + dt, 0.1);
      while (s.acc >= SUB && !r.asleep) {
        s.acc -= SUB;
        if (s.fixture) {
          const fb = s.fixture;
          const vy = fb.v[1];
          const before: V3 | undefined = fb.held ? [...fb.p] : undefined;
          stepBody(fb, SUB, COLLIDERS, [], fb.held ? s.fixtureTarget : undefined);
          heldContacts(fb, before, looseContacts);
          // The glass breaks on the first hard contact.
          if (s.glass && (fb.grounded || Math.abs(fb.v[1] - vy) > 1.2)) {
            v2.set(0, -0.08, 0).applyQuaternion(s.fq).add(v1.set(...fb.p));
            shatter(s, v2);
            part.glass!.visible = false;
          }
          // The cable trails the fixture.
          const top = v2.set(0, 0.1, 0).applyQuaternion(s.fq);
          const last = r.p.length - 1;
          stepRope(r, SUB, undefined, tearAt, 0.006);
          r.p[last] = [fb.p[0] + top.x, fb.p[1] + top.y, fb.p[2] + top.z];
          r.asleep = fb.asleep;
        } else {
          stepRope(r, SUB, s.grab ?? undefined, tearAt);
        }
      }
      // Tear rule, fed with how fast the pointer moves away from the anchor.
      if (s.grab && !s.torn) {
        const a = r.anchor;
        const dist = Math.hypot(s.grab[0] - a[0], s.grab[1] - a[1], s.grab[2] - a[2]);
        s.pull = s.pull * 0.5 + ((dist - s.lastDist) / Math.max(dt, 1e-3)) * 0.5;
        s.lastDist = dist;
        const ev = tearCheck(s.tear, r.demand, s.pull, tearAt, dt);
        if (ev === "warn") s.flicker = Math.max(s.flicker, 0.22);
        if (ev === "tear") tear(s);
        s.shake = r.demand >= tearAt * 0.7 ? Math.min(1, r.demand / tearAt) : 0;
      } else s.shake = 0;

      // Fixture pose.
      const last = r.p.length - 1;
      const f = r.p[last];
      if (s.fixture) {
        const fb = s.fixture;
        if (fb.grounded || (fb.held && s.fixtureTarget?.[1] === fb.r)) {
          // Lying on its side.
          v1.set(0, -1, 0).applyQuaternion(s.fq);
          v1.y = 0;
          if (v1.lengthSq() < 1e-4) v1.set(1, 0, 0);
          q1.setFromUnitVectors(DOWN, v1.normalize());
          s.fq.slerp(q1, 1 - Math.exp(-dt * 8));
        } else s.fq.premultiply(q1.setFromAxisAngle(v1.set(1, 0, 0.3).normalize(), dt * 6));
        v1.set(0, 0.1, 0).applyQuaternion(s.fq);
        part.fixture!.position.set(fb.p[0] + v1.x, fb.p[1] + v1.y, fb.p[2] + v1.z);
      } else {
        v1.set(f[0] - r.p[last - 1][0], f[1] - r.p[last - 1][1], f[2] - r.p[last - 1][2]).normalize();
        s.fq.setFromUnitVectors(DOWN, v1);
        part.fixture!.position.set(f[0], f[1], f[2]);
        if (s.shake && !reduced) part.fixture!.position.add(v1.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.006 * s.shake));
      }
      part.fixture!.quaternion.copy(s.fq);
      drawCable(part.cable!, r);

      // Light: on, flickering, or out.
      const want = s.torn ? 0 : 1;
      if (s.flicker > 0) {
        s.flicker = Math.max(0, s.flicker - dt);
        s.power = Math.random() < 0.5 ? 0.15 : want;
        if (s.flicker === 0) s.power = want;
      } else s.power += (want - s.power) * Math.min(1, dt * (s.hang !== null ? 3 : 10));
      if (Math.abs(s.power - want) < 0.005 && !s.flicker) s.power = want;
      lightPool(i, delta);

      // Shards: a short burst, then they fade (no lasting physics).
      if (s.shards && part.shards) {
        s.shardT += dt;
        for (const [k, sh] of s.shards.entries()) {
          sh.v[1] -= 9.81 * dt;
          for (let a = 0; a < 3; a++) sh.p[a] += sh.v[a] * dt;
          if (sh.p[1] < 0.004) {
            sh.p[1] = 0.004;
            sh.v[1] *= -0.25;
            sh.v[0] *= 0.55;
            sh.v[2] *= 0.55;
            sh.spin *= 0.5;
          }
          sh.angle += sh.spin * dt;
          mat.compose(v1.set(...sh.p), q1.setFromAxisAngle(sh.axis, sh.angle), v2.setScalar(sh.s));
          part.shards.setMatrixAt(k, mat);
        }
        part.shards.instanceMatrix.needsUpdate = true;
        part.shards.visible = true;
        m.shard[i].opacity = 0.9 * Math.max(0, 1 - Math.max(0, s.shardT - 2.6) / 0.5);
        if (s.shardT > 3.1) {
          s.shards = null;
          part.shards.visible = false;
        }
      }

      // Changed: torn, or still swinging 3 s after it was let go.
      s.swingT = !s.torn && !s.grab && swing(r) > 0.03 ? s.swingT + dt : 0;
      const changed = s.torn || s.swingT > 3;
      if (changed !== s.changed) {
        s.changed = changed;
        setChanged(LAMPS[i].id, changed);
      }
    }
  });

  return (
    <group ref={root}>
      {high && <spotLight ref={light} target={lightTarget} color={WARM} intensity={0} distance={5} penumbra={0.42} decay={2} />}
      <primitive object={lightTarget} />
      {LAMPS.map((lamp, i) => {
        const s = () => sims[i];
        // The fixture follows its rope, never the viewport; the canopy stays fixed across orientation.
        const { anchor } = lamp;
        const { p } = sims[i].rope;
        const end = p[p.length - 1];
        return (
          <group key={lamp.id}>
            {/* Ceiling canopy */}
            <mesh name={`lamp-anchor-${lamp.station}`}
              position={[anchor[0], anchor[1] - 0.012, anchor[2]]}
              material={m.brass}
            >
              <cylinderGeometry args={[0.05, 0.06, 0.024, 24]} />
            </mesh>
            <instancedMesh
              ref={(c) => {
                parts.current[i].cable = c;
                // Frames update it only while the lamp moves.
                if (c) drawCable(c, sims[i].rope);
              }}
              args={[undefined, undefined, SEGMENTS]}
              material={m.cord}
              frustumCulled={false}
            >
              <cylinderGeometry args={[0.005, 0.005, 1, 6, 1, true]} />
            </instancedMesh>
            <group
              name={lamp.id}
              ref={(g) => {
                parts.current[i].fixture = g;
              }}
              position={[end[0], end[1], end[2]]}
              onPointerOver={(e) => {
                e.stopPropagation();
                setCursor("grab");
                const st = s();
                // Brushing past a lamp makes it sway a little.
                if (!st.torn && !reduced && performance.now() - st.hoverAt > 900) {
                  st.hoverAt = performance.now();
                  v1.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar((Math.random() < 0.5 ? -1 : 1) * 0.35);
                  nudge(st.rope, [v1.x, 0, v1.z]);
                }
              }}
              onPointerOut={() => setCursor("")}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                const st = s();
                if (st.torn) {
                  const fb = st.fixture;
                  if (!fb || cancelFixtureDrag.current || (e.pointerType === "mouse" ? e.button !== 0 : !e.isPrimary)) return e.stopPropagation();
                  const offset: V3 = [fb.p[0] - e.point.x, fb.p[1] - e.point.y, fb.p[2] - e.point.z];
                  // A floor drag should slide the debris even if the pointer moves upward.
                  const onFloor = fb.grounded && fb.p[1] <= fb.r + 0.015;
                  cancelFixtureDrag.current = drag(e, {
                    start: () => {
                      st.fixtureTarget = [...fb.p];
                      fb.held = true;
                      fb.asleep = false;
                      fb.still = 0;
                      st.rope.asleep = false;
                      setDragging(true);
                      setCursor("grabbing");
                    },
                    supportHeight: () => fb.r - offset[1],
                    lockToSupport: () => onFloor,
                    move: (pt, floor) => { st.fixtureTarget = looseBodyTarget(pt, offset, fb.r, floor); },
                    onCleanup: () => { cancelFixtureDrag.current = undefined; },
                    end: (tap) => {
                      if (tap) return;
                      fb.held = false;
                      st.fixtureTarget = undefined;
                      setDragging(false);
                      setCursor("");
                    },
                  });
                  return;
                }
                drag(e, {
                  start: (isTouch) => {
                    const f = st.rope.p[st.rope.p.length - 1];
                    st.offset = [f[0] - e.point.x, f[1] - e.point.y, f[2] - e.point.z];
                    st.grab = [...f];
                    st.rope.asleep = false;
                    st.tear = tearState();
                    st.lastDist = ropeLength(st.rope);
                    st.pull = 0;
                    void isTouch;
                    setDragging(true);
                    setCursor("grabbing");
                  },
                  move: (pt) => {
                    if (st.grab) st.grab = [pt.x + st.offset[0], pt.y + st.offset[1], pt.z + st.offset[2]];
                  },
                  end: (tap) => {
                    st.grab = null;
                    setDragging(false);
                    if (tap && !st.torn) {
                      v1.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(reduced ? 0.3 : 0.9);
                      nudge(st.rope, [v1.x, 0, v1.z]);
                    }
                    setCursor(st.torn ? "" : "grab");
                  },
                });
              }}
            >
              <mesh geometry={m.shade} material={m.metal} castShadow />
              <mesh position-y={-0.012} material={m.brass}>
                <cylinderGeometry args={[0.018, 0.018, 0.03, 16]} />
              </mesh>
              <mesh
                ref={(g) => {
                  parts.current[i].glass = g;
                }}
                position-y={-0.115}
                material={m.glass[i]}
                raycast={function (this: THREE.Mesh, ray, hits) { if (this.visible) THREE.Mesh.prototype.raycast.call(this, ray, hits); }}
              >
                <sphereGeometry args={[0.07, 24, 16]} />
              </mesh>
              <sprite
                ref={(g) => {
                  parts.current[i].glow = g;
                }}
                position-y={-0.12}
                scale={0.75}
                material={m.glowMat[i]}
                raycast={function (this: THREE.Sprite, ray, hits) { if (!s().torn) THREE.Sprite.prototype.raycast.call(this, ray, hits); }}
              />
              {/* Hit area a bit larger than the shade, easier on touch. */}
              <mesh position-y={-0.08} visible={false}>
                <sphereGeometry args={[0.17, 8, 6]} />
              </mesh>
            </group>
            <mesh
              ref={(g) => {
                parts.current[i].pool = g;
              }}
              name={`lamp-pool-${lamp.station}`}
              rotation-x={-Math.PI / 2}
              position={[end[0], 0.004, end[2]]}
              scale={1.7}
              material={m.poolMat[i]}
              raycast={() => null}
            >
              <planeGeometry />
            </mesh>
            <mesh name={`lamp-beam-${lamp.station}`} ref={(beam) => { parts.current[i].beam = beam; }}
              geometry={m.beamGeo} material={m.beam[i]} visible={false} raycast={() => null} />
            <instancedMesh
              ref={(c) => {
                parts.current[i].shards = c;
              }}
              args={[m.shardGeo, m.shard[i], SHARDS]}
              visible={false}
              frustumCulled={false}
              raycast={() => null}
            />
          </group>
        );
      })}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Station hover glow (brief §2): a soft light comes on and a bright pulse runs around
// the station's outline. Fades in and out; costs nothing while hidden.

const glowVertex = /* glsl */ `
varying vec2 vUv;
varying float vFacing;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;
const glowFragment = /* glsl */ `
uniform float uTime;
uniform float uFade;
uniform float uHalo;
uniform vec3 uA;
uniform vec3 uB;
varying vec2 vUv;
varying float vFacing;
void main() {
  float u = vUv.x;
  float h1 = pow(1.0 - fract(u - uTime * 0.18), 7.0);
  float h2 = pow(1.0 - fract(u + 0.5 - uTime * 0.18), 7.0);
  vec3 col = mix(uA, uB, 0.5 + 0.5 * sin(u * 12.566 - uTime * 0.8));
  float a = (0.28 + 2.4 * (h1 + h2)) * uFade;
  if (uHalo > 0.5) a *= 0.32 * pow(vFacing, 1.6);
  gl_FragColor = vec4(col * a, 1.0);
}`;

function roundedRect(w: number, h: number, r: number): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const corners: [number, number, number][] = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, Math.PI / 2], [-w / 2 + r, -h / 2 + r, Math.PI], [w / 2 - r, -h / 2 + r, (3 * Math.PI) / 2]];
  for (const [cx, cy, a0] of corners) for (let k = 0; k <= 6; k++) pts.push(new THREE.Vector3(cx + Math.cos(a0 + (k / 6) * (Math.PI / 2)) * r, cy + Math.sin(a0 + (k / 6) * (Math.PI / 2)) * r, 0));
  return pts;
}

type GlowDef = { id: StationId; paths: THREE.Vector3[][]; pos: V3; rotY: number; a: string; b: string };
const GLOWS: GlowDef[] = [
  {
    id: "arcade",
    paths: [CABINET_HALF + CABINET_SIDE + 0.012, -CABINET_HALF - CABINET_SIDE - 0.012].map((x) => CABINET_PROFILE.map(([z, y]) => new THREE.Vector3(x, y + (y === 0 ? 0.01 : 0), z + 0.005))),
    pos: ARCADE.pos,
    rotY: ARCADE.rotY,
    a: "#3ae8ff",
    b: "#ff4fa3",
  },
  {
    id: "computer",
    paths: [roundedRect(SURFACES.computer.w + 0.075, SURFACES.computer.h + 0.075, 0.025)],
    pos: [SURFACES.computer.center[0], SURFACES.computer.center[1], SURFACES.computer.center[2] + 0.004],
    rotY: 0,
    a: "#7fb2ff",
    b: "#c58bff",
  },
  {
    id: "whiteboard",
    paths: [roundedRect(WHITEBOARD.w + 0.11, WHITEBOARD.h + 0.11, 0.03)],
    pos: [WHITEBOARD.pos[0] + Math.sin(WHITEBOARD.rotY) * 0.012, WHITEBOARD.pos[1], WHITEBOARD.pos[2] + Math.cos(WHITEBOARD.rotY) * 0.012],
    rotY: WHITEBOARD.rotY,
    a: "#ffd9a8",
    b: "#7fb2ff",
  },
];

export function StationGlow({ glow, reduced }: { glow: StationId | null; reduced: boolean }) {
  const items = useMemo(
    () =>
      GLOWS.map((g) => {
        const uniforms = (halo: number) => ({ uTime: { value: 0 }, uFade: { value: 0 }, uHalo: { value: halo }, uA: { value: new THREE.Color(g.a).multiplyScalar(1.6) }, uB: { value: new THREE.Color(g.b).multiplyScalar(1.6) } });
        const mat = (halo: number) => new THREE.ShaderMaterial({ vertexShader: glowVertex, fragmentShader: glowFragment, uniforms: uniforms(halo), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
        const curves = g.paths.map((p) => new THREE.CatmullRomCurve3(p, true, "catmullrom", g.id === "arcade" ? 0.05 : 0.5));
        return {
          g,
          core: mat(0),
          halo: mat(1),
          coreGeo: curves.map((c) => new THREE.TubeGeometry(c, 220, 0.0055, 6, true)),
          haloGeo: curves.map((c) => new THREE.TubeGeometry(c, 220, 0.03, 10, true)),
          fade: 0,
        };
      }),
    [],
  );
  useEffect(
    () => () => {
      for (const it of items) for (const x of [it.core, it.halo, ...it.coreGeo, ...it.haloGeo]) x.dispose();
    },
    [items],
  );
  const groups = useRef<(THREE.Group | null)[]>([]);
  const size = useThree((state) => state.size);
  const desk = deskRimPose(size.width, size.height);
  useFrame(({ clock }, delta) => {
    for (const [i, it] of items.entries()) {
      const want = glow === it.g.id ? 1 : 0;
      if (want === 0 && it.fade === 0) continue;
      it.fade = spotlightStep(it.fade, want === 1, delta, reduced);
      const t = reduced ? 0.7 : clock.elapsedTime;
      for (const mtl of [it.core, it.halo]) {
        mtl.uniforms.uTime.value = t;
        mtl.uniforms.uFade.value = it.fade;
      }
      const g = groups.current[i];
      if (g) g.visible = it.fade > 0;
    }
  });
  return (
    <>
      {items.map((it, i) => (
        <group key={it.g.id}>
          <group
            ref={(g) => {
              groups.current[i] = g;
            }}
            name={`station-rim-${it.g.id}`}
            position={it.g.id === "computer" ? desk.pos : it.g.pos}
            rotation-y={it.g.rotY}
            rotation-z={it.g.id === "computer" ? desk.rotZ : 0}
            visible={false}
          >
            {it.coreGeo.map((geo, k) => (
              <mesh key={k} geometry={geo} material={it.core} raycast={() => null} />
            ))}
            {it.haloGeo.map((geo, k) => (
              <mesh key={`h${k}`} geometry={geo} material={it.halo} raycast={() => null} />
            ))}
          </group>
        </group>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Reactive furniture (tier C): hover or click gives a small spring, then it settles.

export type ReactKind = "squash" | "sway" | "tilt";

export function Reactive({ kind, reduced, children, ...group }: { kind: ReactKind; reduced: boolean; children: ReactNode } & Omit<ThreeElements["group"], "children">) {
  const ref = useRef<THREE.Group>(null);
  const st = useRef({ x: 0, v: 0, hoverAt: 0 });
  const kick = (amount: number) => {
    if (reduced) return;
    st.current.v += amount;
  };
  useFrame((_, delta) => {
    const s = st.current;
    if (Math.abs(s.x) < 1e-4 && Math.abs(s.v) < 1e-4) return;
    const dt = Math.min(delta, 1 / 30);
    // Underdamped spring: a couple of wobbles, then rest.
    s.v += (-160 * s.x - 7 * s.v) * dt;
    s.x += s.v * dt;
    const g = ref.current;
    if (!g) return;
    if (kind === "squash") g.scale.set(1 + s.x * 0.5, 1 - s.x, 1 + s.x * 0.5);
    else if (kind === "sway") g.rotation.z = s.x * 1.4;
    else g.rotation.z = s.x * 1.2;
    if (Math.abs(s.x) < 1e-4 && Math.abs(s.v) < 1e-4) {
      s.x = s.v = 0;
      g.scale.set(1, 1, 1);
      g.rotation.z = 0;
    }
  });
  return (
    <group
      ref={ref}
      {...group}
      onPointerOver={(e) => {
        e.stopPropagation();
        setCursor("pointer");
        if (performance.now() - st.current.hoverAt > 700) {
          st.current.hoverAt = performance.now();
          kick(0.12);
        }
      }}
      onPointerOut={() => setCursor("")}
      onClick={(e) => {
        e.stopPropagation();
        if (!clickSuppressed()) kick(0.4); // the end of a room pan is not a tap
      }}
    >
      {children}
    </group>
  );
}

/** Enables layer 1 on the camera and the raycaster, once. */
export function LiveLayer() {
  const camera = useThree((s) => s.camera);
  const raycaster = useThree((s) => s.raycaster);
  useLayoutEffect(() => {
    camera.layers.enable(LIVE_LAYER);
    raycaster.layers.enable(LIVE_LAYER);
  }, [camera, raycaster]);
  return null;
}
