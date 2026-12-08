"use client";

import { create } from "zustand";
import { IDLE, type ArcadeInput } from "./arcadeInput";

type RoomState = {
  /** Objects that differ from the initial room (moved props, torn or swinging lamps). */
  changed: Record<string, true>;
  setChanged: (id: string, changed: boolean) => void;
  /** Bumped by the reset control; every object animates home when it changes. */
  resetAt: number;
  reset: () => void;
  /** A prop or lamp is being dragged: the camera holds its parallax still. */
  dragging: boolean;
  setDragging: (d: boolean) => void;
  /** Read every frame with getState(), so updates never re-render React. */
  arcade: ArcadeInput;
  setArcade: (a: ArcadeInput) => void;
};

export const useRoom = create<RoomState>((set, get) => ({
  changed: {},
  setChanged: (id, changed) => {
    const cur = get().changed;
    if (!!cur[id] === changed) return;
    const next = { ...cur };
    if (changed) next[id] = true;
    else delete next[id];
    set({ changed: next });
  },
  resetAt: 0,
  reset: () => set({ resetAt: get().resetAt + 1 }),
  dragging: false,
  setDragging: (dragging) => set({ dragging }),
  arcade: IDLE,
  setArcade: (arcade) => set({ arcade }),
}));

/** Room differs from its initial state (STEVE-SPEC §2: shows the reset control). */
export const useRoomChanged = () => useRoom((s) => Object.keys(s.changed).length > 0);

/** A click that ends a drag must not also select a station under the pointer. */
let suppressUntil = 0;
export const suppressClick = () => (suppressUntil = performance.now() + 250);
export const clickSuppressed = () => performance.now() < suppressUntil;
