// Adaptive rendering quality. After a warm-up, two consecutive slow windows
// step the tier down once; it never steps back up, so it cannot oscillate.
// Tiers change rendering detail and traffic density only, never controls or physics.

export type Quality = "high" | "low" | "minimal";

export const QUALITY_WARMUP_S = 5;
export const QUALITY_WINDOW_S = 3;
/** Step down when a window averages below this many frames per second. */
export const QUALITY_FLOOR_FPS: Record<Quality, number> = { high: 45, low: 28, minimal: 0 };
const NEXT: Record<Quality, Quality> = { high: "low", low: "minimal", minimal: "minimal" };

export function createQualityGovernor(start: Quality) {
  let quality = start;
  let live = 0;
  let t = 0;
  let frames = 0;
  let slow = 0;
  return {
    get quality() {
      return quality;
    },
    /** Pauses and loading must not count as slow frames. */
    pause() {
      t = frames = 0;
    },
    /** Feed one rendered frame; returns the new tier when it changes. */
    frame(dt: number): Quality | null {
      live += dt;
      if (live < QUALITY_WARMUP_S) return null;
      t += dt;
      frames++;
      if (t < QUALITY_WINDOW_S) return null;
      const fps = frames / t;
      t = frames = 0;
      slow = fps < QUALITY_FLOOR_FPS[quality] ? slow + 1 : 0;
      if (slow < 2 || quality === "minimal") return null;
      slow = 0;
      live = 0; // the new tier gets its own warm-up (shader recompiles, shadow maps)
      quality = NEXT[quality];
      return quality;
    },
  };
}

/** Software rasterisers draw WebGL on the CPU: the room should start at its lightest tier there. */
export function classifyRenderer(renderer: string): "software" | "gpu" {
  return /swiftshader|llvmpipe|softpipe|software|basic render driver|mesa offscreen/i.test(renderer) ? "software" : "gpu";
}

/** Browser only: reads the unmasked renderer string once (falls back to "gpu" when hidden). */
export function gpuTier(): "software" | "gpu" {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (!gl) return "gpu";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return classifyRenderer(name);
  } catch {
    return "gpu";
  }
}
