import { CONTROL_PANEL } from "./layout";
import { arcadeToWorld, type Vec3 } from "./stations";

export type PickerDirection = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

export const pickerStep: Record<PickerDirection, number> = {
  ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2,
};

export function movePicker(index: number, direction: PickerDirection, count: number) {
  return (index + pickerStep[direction] + count) % count;
}

export type CabinetTileSelection = {
  "data-cabinet-selected": true | undefined;
  "aria-selected": boolean;
  tabIndex: 0 | -1;
};

/** Exactly one tile is selected. Others stay out of the tab order (roving tabindex). */
export function cabinetTileSelection(index: number, selected: number): CabinetTileSelection {
  const on = index === selected;
  return {
    "data-cabinet-selected": on ? true : undefined,
    "aria-selected": on,
    tabIndex: on ? 0 : -1,
  };
}

/**
 * iOS keeps focus on the tile that was autofocused when the stick moves the
 * highlight. If focus is sitting on a tile, move it with the selection so the
 * focused element and the frame are the same tile. A focused joystick is left
 * alone: blurring it would drop the stick.
 */
export function focusSelectedCabinetTile(
  tiles: readonly ({ focus(options?: { preventScroll?: boolean }): void } | null)[],
  selected: number,
  active: unknown,
) {
  const next = tiles[selected];
  if (!next || active === next) return;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] && tiles[i] === active) {
      next.focus({ preventScroll: true });
      return;
    }
  }
}

export function stickDirection(dx: number, dy: number, previous: PickerDirection | null): PickerDirection | null {
  // Hysteresis near center keeps a small bounce from triggering a second move.
  if (Math.hypot(dx, dy) < (previous ? 9 : 17)) return null;
  if (previous && Math.hypot(dx, dy) < 17) return previous;
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? "ArrowLeft" : "ArrowRight";
  return dy < 0 ? "ArrowUp" : "ArrowDown";
}

function controlWorldPoint(x: number, y: number, z: number): Vec3 {
  const [px, py, pz] = CONTROL_PANEL.pos;
  const cos = Math.cos(CONTROL_PANEL.tiltX);
  const sin = Math.sin(CONTROL_PANEL.tiltX);
  return arcadeToWorld([px + x, py + y * cos - z * sin, pz + y * sin + z * cos]);
}

/** The HTML hit targets are centered on the same positions as the 3D joystick and buttons. */
export const pickerControls = [
  controlWorldPoint(CONTROL_PANEL.stick[0], CONTROL_PANEL.stickTop - 0.021, CONTROL_PANEL.stick[2]),
  ...CONTROL_PANEL.buttons.map((x, i) => controlWorldPoint(x, 0.02, i % 2 ? 0.02 : -0.02)),
];
