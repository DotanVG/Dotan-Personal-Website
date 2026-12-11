// Interactive layout: grabbable props, pendant lamps, colliders and the station keep-out
// zones (STEVE-SPEC §1). Pure data so Node tests can check sightlines and placements.
import type { Box, ContactSurface, V3 } from "./physics";
import { ARCADE, STATIONS, SURFACES, WHITEBOARD, arcadeToWorld, type StationId } from "./stations";

export type PropKind = "mug" | "can" | "cube" | "ball" | "controller" | "duck" | "lava";
/** `r` is the collision sphere; the mesh sits on it (its base is r below the centre). */
export type PropDef = { id: string; kind: PropKind; home: V3; r: number; yaw: number; label: string };

const DESK_Y = 0.7725;

export const PROPS: PropDef[] = [
  { id: "mug", kind: "mug", home: [0.87, DESK_Y + 0.05, -2.4], r: 0.05, yaw: 0.6, label: "coffee mug" },
  { id: "cube", kind: "cube", home: [1.02, DESK_Y + 0.03, -2.26], r: 0.03, yaw: 0.35, label: "puzzle cube" },
  { id: "can", kind: "can", home: [-0.36, DESK_Y + 0.062, -2.3], r: 0.045, yaw: 0, label: "soda can" },
  { id: "ball", kind: "ball", home: [-0.7, 0.11, -1.2], r: 0.11, yaw: 0, label: "ball" },
  { id: "controller", kind: "controller", home: [0.77, DESK_Y + 0.054, -2.238], r: 0.054, yaw: -0.4, label: "game controller" },
  { id: "desk-lava-lamp", kind: "lava", home: [0.99, DESK_Y + 0.125, -2.72], r: 0.125, yaw: 0, label: "lava lamp" },
  { id: "duck", kind: "duck", home: arcadeToWorld([0.17, 1.92 + 0.055, -0.12]), r: 0.055, yaw: ARCADE.rotY + 0.5, label: "rubber duck" },
];

/** Rotate a local offset by the station's yaw and add its world position. */
function placed(pos: V3, rotY: number, [x, y, z]: V3): V3 {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [pos[0] + x * c + z * s, pos[1] + y, pos[2] - x * s + z * c];
}
const box = (c: V3, h: V3, rotY = 0, surface: ContactSurface = "table"): Box => ({ c, h, rotY, surface });
const arcadeBox = (c: V3, h: V3) => box(arcadeToWorld(c), h, ARCADE.rotY, "arcade");
const boardBox = (c: V3, h: V3) => box(placed(WHITEBOARD.pos, WHITEBOARD.rotY, c), h, WHITEBOARD.rotY, "board");
export const LOUNGE = { pos: [2.35, 0, 1.25] as V3, rotY: -2.3 };
const loungeBox = (c: V3, h: V3) => box(placed(LOUNGE.pos, LOUNGE.rotY, c), h, LOUNGE.rotY, "soft");

/** Furniture the props bounce off. Rough boxes: props are small and the eye forgives. */
export const COLLIDERS: Box[] = [
  box([0.25, 0.75, -2.55], [0.95, 0.0225, 0.39]), // desk top
  box([0.25, 1.14, -2.625], [0.48, 0.29, 0.03], 0, "glass"), // monitor
  box([-0.5, 0.98, -2.55], [0.12, 0.21, 0.12], 0, "metal"), // desk lamp
  arcadeBox([0, 0.96, -0.05], [0.4, 0.96, 0.35]), // cabinet body
  arcadeBox([0, 1.0, 0.37], [0.4, 0.1, 0.08]), // control panel ledge
  boardBox([0, 0, -0.01], [1.08, 0.63, 0.03]), // whiteboard
  ...[-1, 1].map((sx) => boardBox([sx * (WHITEBOARD.w / 2 + 0.06), -0.42, 0], [0.03, 1.03, 0.31])), // stand posts + feet
  loungeBox([0, 0.22, 0], [0.51, 0.215, 0.42]), // seat
  loungeBox([0, 0.62, -0.36], [0.45, 0.3, 0.1]), // back
  ...[-1, 1].map((sx) => loungeBox([sx * 0.43, 0.45, 0], [0.06, 0.15, 0.39])), // arms
  box([-1.2, 0.45, -2.62], [0.19, 0.45, 0.19], 0, "soft"), // plant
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

export type LampDef = { id: string; station: StationId; anchor: V3; length: number };
export const LAMPS: LampDef[] = STATIONS.map((station, i) => {
  const { center: [x, , z], normal: [nx, , nz] } = SURFACES[station];
  // Hang just in front of each station so the beam illuminates its front rather than its back.
  return { id: ["lamp-left", "lamp-mid", "lamp-right"][i], station, anchor: [x + nx * 0.92, 3, z + nz * 0.92], length: [0.69, 0.62, 0.74][i] };
});
/** Shade + globe below the cable's end. */
export const FIXTURE_DROP = 0.2;
export const FIXTURE_R = 0.13;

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
