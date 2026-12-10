// Interactive layout: grabbable props, pendant lamps, colliders and the station keep-out
// zones (STEVE-SPEC §1). Pure data so Node tests can check sightlines and placements.
import type { Box, V3 } from "./physics";
import { ARCADE, FOV, WHITEBOARD, arcadeToWorld, poseFor } from "./stations";

export type PropKind = "mug" | "can" | "cube" | "ball" | "controller" | "duck";
/** `r` is the collision sphere; the mesh sits on it (its base is r below the centre). */
export type PropDef = { id: string; kind: PropKind; home: V3; r: number; yaw: number; label: string };

const DESK_Y = 0.7725;

export const PROPS: PropDef[] = [
  { id: "mug", kind: "mug", home: [0.87, DESK_Y + 0.05, -2.4], r: 0.05, yaw: 0.6, label: "coffee mug" },
  { id: "cube", kind: "cube", home: [1.02, DESK_Y + 0.03, -2.26], r: 0.03, yaw: 0.35, label: "puzzle cube" },
  { id: "can", kind: "can", home: [-0.36, DESK_Y + 0.062, -2.3], r: 0.045, yaw: 0, label: "soda can" },
  { id: "ball", kind: "ball", home: [-0.7, 0.11, -1.2], r: 0.11, yaw: 0, label: "ball" },
  { id: "controller", kind: "controller", home: [0.9, 0.045, -1.05], r: 0.045, yaw: -0.4, label: "game controller" },
  { id: "duck", kind: "duck", home: arcadeToWorld([0.17, 1.92 + 0.055, -0.12]), r: 0.055, yaw: ARCADE.rotY + 0.5, label: "rubber duck" },
];

/** Rotate a local offset by the station's yaw and add its world position. */
function placed(pos: V3, rotY: number, [x, y, z]: V3): V3 {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [pos[0] + x * c + z * s, pos[1] + y, pos[2] - x * s + z * c];
}
const box = (c: V3, h: V3, rotY = 0): Box => ({ c, h, rotY });
const arcadeBox = (c: V3, h: V3) => box(arcadeToWorld(c), h, ARCADE.rotY);
const boardBox = (c: V3, h: V3) => box(placed(WHITEBOARD.pos, WHITEBOARD.rotY, c), h, WHITEBOARD.rotY);
export const LOUNGE = { pos: [2.35, 0, 1.25] as V3, rotY: -2.3 };
const loungeBox = (c: V3, h: V3) => box(placed(LOUNGE.pos, LOUNGE.rotY, c), h, LOUNGE.rotY);

/** Furniture the props bounce off. Rough boxes: props are small and the eye forgives. */
export const COLLIDERS: Box[] = [
  box([0.25, 0.75, -2.55], [0.95, 0.0225, 0.39]), // desk top
  box([0.25, 1.14, -2.625], [0.48, 0.29, 0.03]), // monitor
  box([-0.5, 0.98, -2.55], [0.12, 0.21, 0.12]), // desk lamp
  arcadeBox([0, 0.96, -0.05], [0.4, 0.96, 0.35]), // cabinet body
  arcadeBox([0, 1.0, 0.37], [0.4, 0.1, 0.08]), // control panel ledge
  boardBox([0, 0, -0.01], [1.08, 0.63, 0.03]), // whiteboard
  ...[-1, 1].map((sx) => boardBox([sx * (WHITEBOARD.w / 2 + 0.06), -0.42, 0], [0.03, 1.03, 0.31])), // stand posts + feet
  loungeBox([0, 0.22, 0], [0.51, 0.215, 0.42]), // seat
  loungeBox([0, 0.62, -0.36], [0.45, 0.3, 0.1]), // back
  ...[-1, 1].map((sx) => loungeBox([sx * 0.43, 0.45, 0], [0.06, 0.15, 0.39])), // arms
  box([-1.2, 0.45, -2.62], [0.19, 0.45, 0.19]), // plant
];

/**
 * Keep-out volumes in front of each station's screen. A released prop inside one slides
 * out sideways, so nothing can hide a screen or a button from the camera.
 */
export const KEEP_OUT: Box[] = [
  arcadeBox([0, 1.4, 0.65], [0.46, 0.55, 0.45]),
  box([0.25, 1.175, -2.18], [0.52, 0.275, 0.44]),
  boardBox([0, 0, 0.45], [1.16, 0.65, 0.45]),
];

// ---------------------------------------------------------------------------
// Pendant lamps (STEVE-SPEC §3): at most four, none in front of a station or in a camera path.

export type LampDef = { id: string; anchor: V3; length: number };
export const LAMPS: LampDef[] = [
  { id: "lamp-left", anchor: [-1.3, 3, -0.55], length: 0.55 },
  { id: "lamp-mid", anchor: [0.3, 3, -0.1], length: 0.48 },
  { id: "lamp-right", anchor: [1.0, 3, 0.5], length: 0.6 },
];
/** Shade + globe below the cable's end. */
export const FIXTURE_DROP = 0.2;
export const FIXTURE_R = 0.13;

/**
 * Cable length for a viewport. Landscape phones frame the room edge to edge and
 * crop the ceiling, so the shades sit above the screen; extra cable drops them
 * back in. Tuned so the shade and bulb stay inside 844×390. Narrow viewports
 * (anchors pulled in, see lampAnchor) take up LAMP_LIFT of cable: on its way in
 * the right shade passes over the overview's sightline to the whiteboard's top
 * edge, and the lift keeps it clear of that line wherever it hangs along the
 * slide. Other viewports keep the authored length.
 */
export function lampLength(lamp: LampDef, width: number, height: number): number {
  return cableFor(lamp, width, height, lampSpread(width, height) < 1);
}

/** Cable taken up while the anchors are pulled in. */
const LAMP_LIFT = 0.1;

function cableFor(lamp: LampDef, width: number, height: number, narrow: boolean): number {
  if (height < 500 && width > height * 1.5) return lamp.length + 0.4;
  return narrow ? lamp.length - LAMP_LIFT : lamp.length;
}

/** CSS px between a shade and either side of the screen: clear of edge-swipe gestures, easy to grab. */
export const LAMP_EDGE_PX = 24;

/**
 * Where the pendant hangs. Narrow viewports (portrait phones, iPad portrait) crop
 * the side walls, and the outer shades would go with them. All anchors slide toward
 * the centre by one shared factor (same spacing, only narrower), just enough that
 * every shade stays LAMP_EDGE_PX inside the overview. Landscape and desktop already
 * have the room and keep the authored anchors. The factor follows the viewport
 * smoothly, so a rotation has no threshold to flip across.
 */
export function lampAnchor(lamp: LampDef, width: number, height: number): V3 {
  const k = lampSpread(width, height);
  return k < 1 ? [lamp.anchor[0] * k, lamp.anchor[1], lamp.anchor[2]] : lamp.anchor;
}

function lampSpread(width: number, height: number): number {
  const { position, target } = poseFor(null, width, height);
  // The overview camera sits on x = 0 and only pitches: depth ignores x, and the
  // visible half-width at a depth is depth · tan(fov/2) · aspect.
  const dy = target[1] - position[1];
  const dz = target[2] - position[2];
  const len = Math.hypot(dy, dz);
  // Half-width per metre of depth, less the edge inset on both sides.
  const halfPerM = Math.tan((FOV * Math.PI) / 360) * (width / height) * (1 - (2 * LAMP_EDGE_PX) / width);
  let k = 1;
  for (const lamp of LAMPS) {
    const [x, y, z] = lamp.anchor;
    if (!x) continue;
    // Depth of the shade's top, the widest-projecting part of the fixture, on the lifted
    // cable the lamp gets whenever k < 1. The authored cable hangs lower, so deeper and
    // narrower on screen: k >= 1 here means it fits too.
    const depth = ((y - cableFor(lamp, width, height, true) - position[1]) * dy + (z - position[2]) * dz) / len;
    k = Math.min(k, Math.max(0, depth * halfPerM - FIXTURE_R) / Math.abs(x));
  }
  return k;
}

/** Framed key art on the back wall, above the arcade and the whiteboard (reactive only). */
export const POSTERS = [
  { id: "poster-left", pos: [-2.62, 2.42, -2.985] as V3, rotY: 0, w: 0.82, url: "https://orbital-breach.vercel.app/" },
  { id: "poster-right", pos: [2.82, 2.42, -2.985] as V3, rotY: 0, w: 0.82, url: "https://count-dawn.vercel.app/" },
];

/** Arcade side profile in (z, y), extruded across x; its outline is the hover glow path. */
export const CABINET_PROFILE: [number, number][] = [
  [-0.4, 0], [0.3, 0], [0.3, 0.9], [0.44, 0.98], [0.42, 1.06], [0.3, 1.1], [0.2, 1.64], [0.32, 1.68], [0.32, 1.92], [-0.4, 1.92],
];
export const CABINET_HALF = 0.36;
export const CABINET_SIDE = 0.035;

/** Control panel on the cabinet (local): low enough that the stick never overlaps the screen. */
export const CONTROL_PANEL = { pos: [0, 1.03, 0.36] as V3, tiltX: 0.28, stick: [-0.17, 0, 0] as V3, stickTop: 0.09, buttons: [0, 0.07, 0.14, 0.21] };
