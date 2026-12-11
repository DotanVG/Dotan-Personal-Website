// Arcade cabinet feedback: turns player input into a joystick direction and four button
// states. Input comes from the parent page (the game picker) or, while a game runs inside
// its cross-origin iframe, from a tiny postMessage bridge in the game (public/arcade-bridge.js).

export type ArcadeInput = { x: number; y: number; buttons: number };
export const IDLE: ArcadeInput = { x: 0, y: 0, buttons: 0 };

/** The bridge's messages. Anything else, or anything malformed, is ignored. */
export type BridgeMessage =
  | { kind: "key"; code: string; down: boolean }
  | { kind: "pointer"; phase: "down" | "move" | "up"; x: number; y: number; button: number }
  | { kind: "look"; dx: number; dy: number }
  | ({ kind: "controls" } & ArcadeInput);

const DIR: Record<string, [number, number]> = {
  ArrowUp: [0, 1], KeyW: [0, 1],
  ArrowDown: [0, -1], KeyS: [0, -1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};
/** Cabinet buttons left to right. */
const BUTTON: Record<string, number> = {
  Space: 0, Enter: 0, KeyJ: 0, KeyZ: 0,
  KeyK: 1, KeyX: 1, ShiftLeft: 1, ShiftRight: 1,
  KeyL: 2, KeyC: 2, KeyE: 2, KeyF: 2,
  KeyI: 3, KeyV: 3, KeyQ: 3, KeyR: 3,
};
/** Only these codes ever cross the frame boundary: no typed text. */
export const BRIDGE_CODES = [...Object.keys(DIR), ...Object.keys(BUTTON)];

const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

export function parseBridgeMessage(data: unknown): BridgeMessage | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.type !== "dv-arcade" || d.v !== 1) return null;
  if (d.kind === "key" && typeof d.code === "string" && BRIDGE_CODES.includes(d.code) && typeof d.down === "boolean")
    return { kind: "key", code: d.code, down: d.down };
  if (d.kind === "pointer" && (d.phase === "down" || d.phase === "move" || d.phase === "up") && num(d.x, -1, 2) && num(d.y, -1, 2) && num(d.button, -1, 4))
    return { kind: "pointer", phase: d.phase, x: d.x as number, y: d.y as number, button: d.button as number };
  if (d.kind === "controls" && num(d.x, -1, 1) && num(d.y, -1, 1) &&
    typeof d.buttons === "number" && Number.isInteger(d.buttons) && d.buttons >= 0 && d.buttons <= 15) {
    return { kind: "controls", x: d.x as number, y: d.y as number, buttons: d.buttons };
  }
  if (d.kind === "look" && num(d.dx, -2000, 2000) && num(d.dy, -2000, 2000)) return { kind: "look", dx: d.dx as number, dy: d.dy as number };
  return null;
}

/** How a game is played, so the cabinet mirrors it (brief §3). */
export type Controls = "keys" | "tap" | "aim";

/**
 * Folds key, touch and mouse events into one cabinet state.
 * keys: arrows/WASD tilt, action keys press. tap: a press is button 0 and a touch drag
 * tilts like a virtual stick. aim: the stick leans towards the mouse (or its locked motion).
 */
export function createMapper(controls: Controls) {
  const keys = new Set<string>();
  let drag: { x0: number; y0: number; x: number; y: number; button: number } | null = null;
  let aim: [number, number] = [0, 0];
  let look: [number, number] = [0, 0];
  let actual: ArcadeInput | null = null;
  let actualAge = 0;
  let usesActual = false;

  function state(): ArcadeInput {
    if (usesActual) return actual ?? IDLE;
    let x = 0;
    let y = 0;
    let buttons = 0;
    for (const k of keys) {
      if (DIR[k]) { x += DIR[k][0]; y += DIR[k][1]; }
      if (BUTTON[k] !== undefined) buttons |= 1 << BUTTON[k];
    }
    if (drag) {
      buttons |= 1 << (drag.button === 2 ? 1 : 0);
      if (controls !== "aim") {
        // A touch drag of ~12 % of the screen is a full tilt.
        x += (drag.x - drag.x0) / 0.12;
        y -= (drag.y - drag.y0) / 0.12;
      }
    }
    // Mouse aim leans the stick only while no movement key is held: movement wins.
    if (controls === "aim" && !x && !y) {
      x = aim[0] + look[0];
      y = aim[1] + look[1];
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y, buttons };
  }

  return {
    feed(m: BridgeMessage): ArcadeInput {
      if (m.kind === "controls") {
        const n = Math.max(1, Math.hypot(m.x, m.y));
        usesActual = true;
        actual = { x: m.x / n, y: m.y / n, buttons: m.buttons };
        actualAge = 0;
        return actual;
      }
      if (usesActual) return state();
      if (m.kind === "key") {
        if (m.down) keys.add(m.code);
        else keys.delete(m.code);
      } else if (m.kind === "pointer") {
        if (m.phase === "down") drag = { x0: m.x, y0: m.y, x: m.x, y: m.y, button: m.button };
        else if (m.phase === "up") drag = null;
        else if (drag) { drag.x = m.x; drag.y = m.y; }
        if (controls === "aim") aim = [Math.max(-1, Math.min(1, (m.x - 0.5) * 2.5)), Math.max(-1, Math.min(1, (0.5 - m.y) * 2.5))];
      } else {
        // Pointer-locked mouse: lean with the motion; decay() eases it back.
        look = [Math.max(-1, Math.min(1, look[0] + m.dx / 60)), Math.max(-1, Math.min(1, look[1] - m.dy / 60))];
      }
      return state();
    },
    /** Called every frame: locked-mouse lean fades when the mouse stops. */
    decay(dt: number): ArcadeInput | null {
      if (usesActual) {
        if (actual && (actualAge += dt) >= 0.75) {
          actual = null;
          return IDLE;
        }
        return null;
      }
      if (!look[0] && !look[1]) return null;
      const k = Math.exp(-dt * 8);
      look = [Math.abs(look[0] * k) < 0.01 ? 0 : look[0] * k, Math.abs(look[1] * k) < 0.01 ? 0 : look[1] * k];
      return state();
    },
    clear(): ArcadeInput {
      usesActual = false;
      actual = null;
      actualAge = 0;
      keys.clear();
      drag = null;
      aim = [0, 0];
      look = [0, 0];
      return state();
    },
  };
}

/** Parent-page keys (the game picker) use the same mapping. */
export const isArcadeKey = (code: string) => code in DIR || code in BUTTON;
