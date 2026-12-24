"use client";

import { create } from "zustand";
import { eraseBoardInk } from "./boardEraser";
import { CoinDrop } from "./coinDrop";
import { IDLE, type ArcadeInput } from "./arcadeInput";
import { initialRubikMoves, appendRubikMove, isRubikSolved, type RubikMove } from "./rubik";

export type BoardPoint = readonly [number, number];
export type BoardInk = "blue" | "black" | "red";
export type BoardStroke = { readonly face: string; readonly ink: BoardInk; readonly points: readonly BoardPoint[] };

type RoomState = {
  boardStrokes: readonly BoardStroke[];
  boardDrawing: boolean;
  setBoardDrawing: (drawing: boolean) => void;
  beginBoardStroke: (point: BoardPoint, ink: BoardInk, face?: string) => void;
  extendBoardStroke: (point: BoardPoint) => void;
  eraseBoardAt: (point: BoardPoint, face: string, from?: BoardPoint) => void;
  /** Objects that differ from the initial room (moved props, torn or swinging lamps). */
  changed: Record<string, true>;
  brokenLamps: readonly string[];
  breakLamp: (id: string) => void;
  setChanged: (id: string, changed: boolean) => void;
  /** Bumped by the reset control; every object animates home when it changes. */
  resetAt: number;
  reset: () => void;
  /** A prop or lamp is being dragged: the camera holds its parallax still. */
  dragging: boolean;
  setDragging: (d: boolean) => void;
  rubikMoves: readonly RubikMove[];
  rubikOpen: boolean;
  rubikMagic: boolean;
  rubikCelebration: number;
  rubikSpinTarget: number;
  rubikSpinAt: number;
  rubikHeld: boolean;
  setRubikGesture: (held: boolean, velocity?: number, at?: number) => void;
  openRubik: () => void;
  closeRubik: () => void;
  turnRubik: (move: RubikMove) => void;
  startRubikMagic: () => void;
  finishRubikMagic: () => void;
  cancelRubikMagic: () => void;
  /** Read every frame with getState(), so updates never re-render React. */
  arcade: ArcadeInput;
  coins: CoinDrop;
  settledCoins: number;
  arcadeGutters: boolean;
  setArcade: (a: ArcadeInput) => void;
};

function keepRecentFaceStrokes(strokes: readonly BoardStroke[], face: string) {
  let count = 0;
  return [...strokes].reverse().filter((stroke) => stroke.face !== face || ++count < 128).reverse();
}

export const useRoom = create<RoomState>((set, get) => ({
  changed: {},
  brokenLamps: [],
  breakLamp: (id) => {
    const lamps = get().brokenLamps;
    if (!lamps.includes(id)) set({ brokenLamps: [...lamps, id] });
  },
  setChanged: (id, changed) => {
    const cur = get().changed;
    if (!!cur[id] === changed) return;
    const next = { ...cur };
    if (changed) next[id] = true;
    else delete next[id];
    set({ changed: next });
  },
  resetAt: 0,
  boardStrokes: [],
  boardDrawing: false,
  setBoardDrawing: (boardDrawing) => set({ boardDrawing }),
  beginBoardStroke: (point, ink, face = "front") => set((state) => ({
    boardDrawing: true,
    boardStrokes: [...keepRecentFaceStrokes(state.boardStrokes, face), { face, ink, points: [point] }],
    changed: { ...state.changed, whiteboardInk: true },
  })),
  eraseBoardAt: (point, face, from = point) => {
    const state = get();
    const dx = point[0] - from[0], dy = point[1] - from[1];
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 12));
    let boardStrokes = state.boardStrokes;
    for (let i = 1; i <= steps; i++) {
      boardStrokes = eraseBoardInk(boardStrokes, face, [from[0] + dx * i / steps, from[1] + dy * i / steps]);
    }
    if (boardStrokes === state.boardStrokes) return;
    const changed = { ...state.changed };
    if (!boardStrokes.length) delete changed.whiteboardInk;
    set({ boardStrokes, changed });
  },
  extendBoardStroke: (point) => {
    const { boardDrawing, boardStrokes } = get();
    const stroke = boardStrokes.at(-1);
    const last = stroke?.points.at(-1);
    if (!boardDrawing || !stroke || !last || stroke.points.length >= 1200 ||
      (point[0] === last[0] && point[1] === last[1])) return;
    set({ boardStrokes: [...boardStrokes.slice(0, -1), { ...stroke, points: [...stroke.points, point] }] });
  },
  reset: () => set((state) => {
    const changed = { ...state.changed };
    delete changed.whiteboardInk;
    delete changed.coins;
    delete changed.rubikPuzzle;
    return { resetAt: state.resetAt + 1, coins: new CoinDrop(), settledCoins: 0, changed, brokenLamps: [], boardStrokes: [], boardDrawing: false, rubikMoves: initialRubikMoves(), rubikOpen: false, rubikMagic: false, rubikSpinTarget: 0, rubikSpinAt: 0, rubikHeld: false };
  }),
  dragging: false,
  setDragging: (dragging) => set({ dragging }),
  rubikMoves: initialRubikMoves(),
  rubikOpen: false,
  rubikMagic: false,
  rubikCelebration: 0,
  rubikSpinTarget: 0,
  rubikSpinAt: 0,
  rubikHeld: false,
  setRubikGesture: (held, velocity = 0, at = 0) => set({ rubikHeld: held, rubikSpinTarget: velocity, rubikSpinAt: at }),
  openRubik: () => { if (!get().rubikMagic) set({ rubikOpen: true }); },
  closeRubik: () => set({ rubikOpen: false }),
  turnRubik: (move) => set((state) => ({
    rubikMoves: appendRubikMove(state.rubikMoves, move),
    changed: { ...state.changed, rubikPuzzle: true },
  })),
  startRubikMagic: () => {
    const state = get();
    if (!state.rubikOpen && !state.rubikMagic && !isRubikSolved(state.rubikMoves)) set({ rubikMagic: true });
  },
  cancelRubikMagic: () => set({ rubikMagic: false, rubikHeld: false, rubikSpinTarget: 0 }),
  finishRubikMagic: () => set((state) => state.rubikMagic ? ({
    rubikMoves: [], rubikMagic: false, rubikCelebration: state.rubikCelebration + 1,
    changed: { ...state.changed, rubikPuzzle: true },
  }) : {}),
  arcade: IDLE,
  coins: new CoinDrop(),
  settledCoins: 0,
  arcadeGutters: false,
  setArcade: (arcade) => set({ arcade }),
}));

/** Room differs from its initial state (STEVE-SPEC §2: shows the reset control). */
export const useRoomChanged = () => useRoom((s) => Object.keys(s.changed).length > 0);

/** A click that ends a drag must not also select a station under the pointer. */
let suppressUntil = 0;
export const suppressClick = () => (suppressUntil = performance.now() + 250);
export const clickSuppressed = () => performance.now() < suppressUntil;

/** The pointer a prop or lamp took on pointerdown: the room must not also turn with it. */
let claimed: { id: number; cancel: () => void } | null = null;
export const claimPointer = (id: number, cancel: () => void) => { claimed = { id, cancel }; };
export const releaseClaim = (id: number) => { if (claimed?.id === id) claimed = null; };
export const pointerClaimed = (id: number) => claimed?.id === id;
/** A second finger may turn an uncommitted prop tap into a room pinch. */
export const cancelPointerClaim = (id: number) => { if (claimed?.id === id) claimed.cancel(); };
