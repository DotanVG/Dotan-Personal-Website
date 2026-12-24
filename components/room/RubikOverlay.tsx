"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import {
  isRubikSolved, rubikCubies, rubikSwipeMove,
  type RubikMove, type RubikOrbit, type RubikVector,
} from "./rubik";
import { RoomAttentionSweep } from "./RoomAttentionSweep";
import styles from "./RubikOverlay.module.css";

type Props = {
  moves: readonly RubikMove[];
  onMove: (move: RubikMove) => void;
  onClose: () => void;
  reducedMotion?: boolean;
};

const initialOrbit: RubikOrbit = { pitch: -25, yaw: -32 };
const axisIndex = { x: 0, y: 1, z: 2 } as const;
const faces: { normal: RubikVector; rotation: string }[] = [
  { normal: [0, 0, 1], rotation: "rotateY(0deg)" },
  { normal: [0, 0, -1], rotation: "rotateY(180deg)" },
  { normal: [1, 0, 0], rotation: "rotateY(90deg)" },
  { normal: [-1, 0, 0], rotation: "rotateY(-90deg)" },
  { normal: [0, 1, 0], rotation: "rotateX(90deg)" },
  { normal: [0, -1, 0], rotation: "rotateX(-90deg)" },
];
const sameVector = (a: RubikVector, b: RubikVector) => a.every((v, i) => v === b[i]);
const turnMs = 235;

type Gesture = {
  pointerId: number;
  x: number;
  y: number;
  orbit: RubikOrbit;
  face?: { normal: RubikVector; position: RubikVector };
  acted: boolean;
};

function rotation(move: RubikMove | null) {
  const d = move ? 90 * move.direction : 0;
  return "rotateX(" + (move?.axis === "x" ? -d : 0) + "deg) rotateY(" +
    (move?.axis === "y" ? d : 0) + "deg) rotateZ(" + (move?.axis === "z" ? -d : 0) + "deg)";
}

const keyMoves: Record<string, RubikMove> = {
  R: { axis: "x", layer: 1, direction: -1 },
  L: { axis: "x", layer: -1, direction: 1 },
  U: { axis: "y", layer: 1, direction: -1 },
  D: { axis: "y", layer: -1, direction: 1 },
  F: { axis: "z", layer: 1, direction: -1 },
  B: { axis: "z", layer: -1, direction: 1 },
  M: { axis: "x", layer: 0, direction: 1 },
  E: { axis: "y", layer: 0, direction: 1 },
  S: { axis: "z", layer: 0, direction: -1 },
};

// A touch release can dismiss the overlay before the browser dispatches its
// trailing click. Keep that one interaction from reaching the room underneath.
function guardCloseReleaseClick(x: number, y: number) {
  const remove = () => {
    window.removeEventListener("click", swallow, true);
    window.removeEventListener("pointerdown", remove, true);
    window.clearTimeout(timer);
  };
  const swallow = (event: MouseEvent) => {
    if (Math.hypot(event.clientX - x, event.clientY - y) > 12) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const timer = window.setTimeout(remove, 500);
  window.addEventListener("click", swallow, true);
  window.addEventListener("pointerdown", remove, { capture: true, once: true });
}

export function RubikOverlay({ moves, onMove, onClose, reducedMotion = false }: Props) {
  const [orbit, setOrbit] = useState<RubikOrbit>(initialOrbit);
  const [turn, setTurn] = useState<RubikMove | null>(null);
  const cubies = useMemo(() => rubikCubies(moves), [moves]);
  const active = useRef<RubikMove | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closePress = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const moveRef = useRef(onMove);
  const closeCallback = useRef(onClose);
  useEffect(() => { moveRef.current = onMove; closeCallback.current = onClose; }, [onMove, onClose]);

  const finish = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const move = active.current;
    if (!move) return;
    active.current = null;
    moveRef.current(move);
    setTurn(null);
  }, []);

  const startTurn = useCallback((move: RubikMove) => {
    if (active.current) return;
    if (reducedMotion) { moveRef.current(move); return; }
    active.current = move;
    setTurn(move);
    timer.current = setTimeout(finish, turnMs + 18);
  }, [finish, reducedMotion]);

  const close = useCallback(() => { finish(); closeCallback.current(); }, [finish]);

  // Touch can suppress a compatibility click after a captured swipe. Close directly
  // on a new, matched touch release, never on a press, cancelled touch, or drag.
  function beginClose(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "mouse" || closePress.current) return;
    event.preventDefault();
    event.stopPropagation();
    closePress.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function endClose(event: ReactPointerEvent<HTMLButtonElement>) {
    const press = closePress.current;
    if (!press || press.pointerId !== event.pointerId) return;
    closePress.current = null;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12 ||
        event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) return;
    guardCloseReleaseClick(event.clientX, event.clientY);
    close();
  }
  function cancelClose(event: ReactPointerEvent<HTMLButtonElement>) {
    if (closePress.current?.pointerId === event.pointerId) closePress.current = null;
  }

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
      const directions: Record<string, [number, number]> = {
        ArrowLeft: [0, -12], ArrowRight: [0, 12], ArrowUp: [-12, 0], ArrowDown: [12, 0],
      };
      const delta = directions[event.key];
      if (delta) {
        event.preventDefault();
        setOrbit(o => ({ pitch: Math.max(-80, Math.min(80, o.pitch + delta[0])), yaw: o.yaw + delta[1] }));
        return;
      }
      const move = keyMoves[event.key.toUpperCase()];
      if (move && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        startTurn(event.shiftKey ? { ...move, direction: move.direction === 1 ? -1 : 1 } : move);
      }
      if (event.key === "Tab") { event.preventDefault(); closeRef.current?.focus(); }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      previous?.focus({ preventScroll: true });
    };
  }, [close, startTurn]);

  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);

  useLayoutEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    // iOS browser pull-to-refresh can take a vertical move before Pointer Events
    // own it. Cancel only touch moves on the cube's gesture surface, not room
    // scroll panels, button taps, or any browser UI outside the page.
    const keepGestureInScene = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    scene.addEventListener("touchmove", keepGestureInScene, { passive: false });
    return () => scene.removeEventListener("touchmove", keepGestureInScene);
  }, []);

  function begin(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || active.current) return;
    const face = (event.target as HTMLElement).closest<HTMLElement>("[data-rubik-face]");
    const read = (s: string | undefined) => s?.split(",").map(Number) as RubikVector | undefined;
    const normal = read(face?.dataset.rubikFace), position = read(face?.dataset.rubikPosition);
    gesture.current = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY, orbit,
      face: normal && position ? { normal, position } : undefined, acted: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function drag(event: ReactPointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.pointerId) return;
    const dx = event.clientX - g.x, dy = event.clientY - g.y;
    if (!g.face) {
      setOrbit({ pitch: Math.max(-80, Math.min(80, g.orbit.pitch - dy * 0.45)), yaw: g.orbit.yaw + dx * 0.55 });
    } else if (!g.acted && Math.hypot(dx, dy) >= 12) {
      const selected = rubikSwipeMove(g.face.position, g.face.normal, dx, dy, g.orbit);
      if (selected) { g.acted = true; startTurn(selected); }
    }
    event.preventDefault();
  }

  function end(event: ReactPointerEvent<HTMLDivElement>) {
    if (gesture.current?.pointerId === event.pointerId) gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  const solved = isRubikSolved(moves);
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Puzzle cube"
      data-rubik-overlay="" data-rubik-solved={String(solved)} data-rubik-turning={String(Boolean(turn))}
      data-rubik-moves={moves.length} onContextMenu={event => event.preventDefault()}>
      <button ref={closeRef} className={styles.close} aria-label="Close puzzle cube" type="button" onClick={close}
        onPointerDown={beginClose} onPointerUp={endClose} onPointerCancel={cancelClose} onLostPointerCapture={cancelClose}>
        {!reducedMotion && <RoomAttentionSweep target="rubik-close" />}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </button>
      <div ref={sceneRef} className={styles.scene} data-rubik-orbit={orbit.pitch + "," + orbit.yaw}
        onPointerDown={begin} onPointerMove={drag} onPointerUp={end} onPointerCancel={end}
        onLostPointerCapture={() => { gesture.current = null; }}>
        <div className={styles.cube} style={{ transform: "rotateX(" + orbit.pitch + "deg) rotateY(" + orbit.yaw + "deg)" }}>
          {cubies.map(cubie => {
            const [x, y, z] = cubie.position;
            const selected = turn && cubie.position[axisIndex[turn.axis]] === turn.layer;
            return (
              <div key={cubie.id} className={styles.turnPivot} style={{
                transform: rotation(selected ? turn : null),
                transition: selected ? "transform " + turnMs + "ms cubic-bezier(.24,.72,.24,1)" : "none",
              }}>
                <div className={styles.cubie} style={{ transform: "translate3d(calc(var(--cube-unit) * " + x +
                  "), calc(var(--cube-unit) * " + -y + "), calc(var(--cube-unit) * " + z + "))" }}>
                  {faces.map(face => {
                    const sticker = cubie.stickers.find(s => sameVector(s.normal, face.normal));
                    return (
                      <div key={face.normal.join(",")} className={styles.face}
                        data-rubik-face={sticker ? face.normal.join(",") : undefined}
                        data-rubik-position={sticker ? cubie.position.join(",") : undefined}
                        data-rubik-color={sticker?.color}
                        style={{
                          transform: face.rotation + " translateZ(calc(var(--cube-unit) / 2 - 1px))",
                          "--sticker": sticker?.color ?? "#171b24",
                        } as CSSProperties}>
                        <span className={styles.sticker} />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className={styles.hint} role="status" aria-live="polite">{solved ? "Solved!" : "Swipe a tile to turn · Swipe outside to orbit"}</p>
      <span className={styles.srOnly}>Keyboard: arrow keys orbit; R, L, U, D, F, B, M, E, or S turn a layer; Shift reverses.</span>
    </div>
  );
}