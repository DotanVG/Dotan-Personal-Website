"use client";
import { createContext, useContext } from "react";
import { GlassLayer, type GlassOptics } from "@/components/liquid-glass/glass-layer";

/**
 * Whether the 3D room is drawing frames. Clear glass bends a picture of what lies behind it; with
 * the scene running that picture has to be taken again every frame (`live`), with it paused the
 * last one stays good and the glass engine can rest.
 */
export const RoomGlassLive = createContext(false);

/** Dark clear glass over the room: a light tint so white labels read on a bright lamp. */
const ROOM: GlassOptics = { tintColor: "rgb(8, 10, 18)", saturation: 1.35, borderColor: "white", borderAlpha: 0.14 };
/** The dock's travelling lens: nearly clear, a rounded bezel that magnifies what it passes. */
const LENS: GlassOptics = { bendMode: "bezel", zoom: 1.12, rimShine: 0.8, dispersion: 0.8, saturation: 1.2 };

type Kind = "button" | "panel" | "track" | "lens";

/**
 * Liquid Glass UI (components/liquid-glass, MIT) tuned for the room. Put it first inside an
 * element marked `data-glass-host`; the host keeps its `.room-glass` CSS look until the first
 * glass frame draws, and keeps it for good where WebGL2 is missing.
 * - button: swells under the pointer, grows when pressed, stretches when held and dragged.
 * - panel: a still sheet (the sound popover).
 * - track: the station rail; it swells when anything on the rail is pressed (`trigger`), never pulls.
 * - lens: the rail's selection; still, clearer, and it magnifies.
 */
export function RoomGlass({ kind = "button", trigger }: { kind?: Kind; trigger?: string }) {
  const live = useContext(RoomGlassLive);
  const lens = kind === "lens";
  return (
    <GlassLayer
      material="clear"
      live={live}
      tint={lens ? 0.06 : kind === "panel" ? 0.42 : 0.3}
      blur={kind === "panel" ? 6 : 0}
      swell={kind === "button" || kind === "track"}
      pull={kind === "button"}
      trigger={trigger}
      optics={lens ? LENS : ROOM}
    />
  );
}
