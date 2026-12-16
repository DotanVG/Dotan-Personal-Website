"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { GlassLayer, type GlassOptics } from "@/components/liquid-glass/glass-layer";

// The room's controls are Liquid Glass UI glass (components/liquid-glass, MIT) over the 3D room.
// The glass is never `live`: live glass repaints its picture of the page on every frame, and seven
// of them on top of the room's own render cost too much on a phone (and in CI's software GL).
// RoomGlassFollow tells it instead, a few times a second while the camera moves and once when it
// stops, so the glass follows the room behind it and costs nothing while the room is still.

const ROOM: GlassOptics = { tintColor: "rgb(8, 10, 18)", saturation: 1.35, borderColor: "white", borderAlpha: 0.14 };
const LENS: GlassOptics = { bendMode: "bezel", zoom: 1.12, rimShine: 0.8, dispersion: 0.8, saturation: 1.2 };

type Kind = "button" | "panel" | "track" | "lens";

export function RoomGlass({ kind = "button", trigger }: { kind?: Kind; trigger?: string }) {
  const lens = kind === "lens";
  return (
    <GlassLayer
      material="clear"
      tint={lens ? 0.06 : kind === "panel" ? 0.42 : 0.3}
      blur={kind === "panel" ? 6 : 0}
      swell={kind === "button" || kind === "track"}
      pull={kind === "button"}
      trigger={trigger}
      optics={lens ? LENS : ROOM}
    />
  );
}

/** Just over the glass's own 120 ms between pictures of a page it has not moved over. */
const EVERY = 0.13;
/** How long the camera has to stay still before the glass takes its last picture. */
const REST = 0.15;

/** Inside the room's Canvas: has the glass read the room again while the camera moves. */
export function RoomGlassFollow({ busy = false }: { busy?: boolean }) {
  const last = useRef<number[] | null>(null);
  const since = useRef(0);
  const still = useRef(0);
  const owed = useRef(false);
  useFrame(({ camera, gl }, delta) => {
    camera.updateMatrixWorld();
    const now = camera.matrixWorld.elements;
    const prev = last.current;
    let moved = busy || !prev;
    if (prev) for (let i = 0; i < 16 && !moved; i++) moved = Math.abs(now[i] - prev[i]) > 1e-5;
    if (moved) last.current = Array.from(now);
    since.current += delta;
    still.current = moved ? 0 : still.current + delta;
    if (moved) owed.current = true;
    const due = (moved && since.current >= EVERY) || (owed.current && !moved && still.current >= REST);
    if (!due) return;
    since.current = 0;
    if (!moved) owed.current = false;
    const root = gl.domElement.closest("[data-room]");
    root?.querySelectorAll("[data-glass-host]").forEach((host) => host.dispatchEvent(new Event("glass-measure")));
  });
  return null;
}
