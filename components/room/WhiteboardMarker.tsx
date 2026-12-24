"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { cn } from "@/lib/cn";
import { useRoom, type BoardInk, type BoardPoint, type BoardStroke } from "./roomStore";
import { useWhiteboardFlip } from "./useWhiteboardFlip";
import { WhiteboardCareerCue } from "./WhiteboardCareerCue";
import { whiteboardPose } from "./whiteboardFlip";
import { wheelPx } from "./wheel";
import { clipBoardSegment, onBoard } from "./whiteboardInk";
import { BOARD_ART_HEIGHT, BOARD_ART_WIDTH, BOARD_ENTRIES, BOARD_INKS as INKS, BOARD_MARKERS } from "./whiteboardContent";

/** Convert from the exact projected board bounds into the mesh texture's coordinates. */
function point(event: PointerEvent<SVGSVGElement>): BoardPoint | null {
  const r = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - r.left) / r.width;
  const y = (event.clientY - r.top) / r.height;
  return !r.width || !r.height
    ? null : [x * BOARD_ART_WIDTH, y * BOARD_ART_HEIGHT];
}

function path(stroke: BoardStroke) {
  const [first, ...rest] = stroke.points;
  if (!first) return "";
  return "M" + first.join(",") + (rest.length ? "L" + rest.map((p) => p.join(",")).join(" ") : "l.01,0");
}

/** Semantic controls projected onto the one 3D board. No HTML face, chassis or tray. */
export function WhiteboardMarker() {
  const [held, setHeld] = useState<BoardInk | "eraser" | null>(null);
  const [returnCue, setReturnCue] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [touchCue, setTouchCue] = useState<string | null>(null);
  const [touchMoving, setTouchMoving] = useState(false);
  const touchIntent = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const faceGesture = useRef<number | null>(null);
  const skipFaceClick = useRef(false);
  const pointer = useRef<number | null>(null);
  const lastInk = useRef<{ point: BoardPoint; face: string } | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const detailCard = useRef<HTMLElement>(null);
  const focusDetail = useRef(false);
  const ink = useRef<SVGSVGElement>(null);
  const marker = useRef<SVGSVGElement>(null);
  const strokes = useRoom((s) => s.boardStrokes);
  const resetAt = useRoom((s) => s.resetAt);
  const flip = useWhiteboardFlip(resetAt);
  const [detail, setDetail] = useState<string | null>(null);
  const skipGripClick = useRef(false);
  const lastWheel = useRef(-Infinity);
  const inkFace = flip.side === "front" ? "front" : detail ? `detail:${detail}` : "blank";
  const entry = flip.side === "back" && detail ? BOARD_ENTRIES.find((item) => item.key === detail) : null;

  const showMarker = useCallback((p: BoardPoint | null) => {
    const node = marker.current;
    const plane = board.current;
    if (!node || !plane) return;
    if (!p || !onBoard(p)) {
      node.style.visibility = "hidden";
      return;
    }
    const x = p[0] / BOARD_ART_WIDTH * plane.clientWidth;
    const y = p[1] / BOARD_ART_HEIGHT * plane.clientHeight;
    // Turn the shaft inward. The tip remains locked to the pointer.
    const side = x > plane.clientWidth - 66 ? -1 : 1;
    const up = y < 36 ? -1 : 1;
    node.style.transform = `translate(${x}px, ${y - 26}px) scale(${side}, ${up})`;
    node.style.visibility = "visible";
  }, []);

  const stop = useCallback((pointerId?: number) => {
    if (pointerId !== undefined && pointer.current !== pointerId) return;
    showMarker(null);
    marker.current?.removeAttribute("data-writing");
    if (pointer.current === null) return;
    pointer.current = null;
    lastInk.current = null;
    useRoom.getState().setBoardDrawing(false);
  }, [showMarker]);

  useEffect(() => () => {
    useRoom.getState().setBoardDrawing(false);
    whiteboardPose.detail = null;
    whiteboardPose.marker = null;
  }, []);

  useEffect(() => {
    const svg = ink.current;
    const block = (e: TouchEvent) => { if (pointer.current !== null) e.preventDefault(); };
    const interrupt = () => stop();
    const onVisibility = () => { if (document.visibilityState === "hidden") interrupt(); };
    svg?.addEventListener("touchmove", block, { passive: false });
    window.addEventListener("blur", interrupt);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      svg?.removeEventListener("touchmove", block);
      window.removeEventListener("blur", interrupt);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [stop]);

  function pick(inkColor: BoardInk | "eraser") {
    stop();
    clearTouchCue();
    setHovered(null);
    setFocused(null);
    const next = held === inkColor ? null : inkColor;
    whiteboardPose.marker = next;
    setReturnCue(next !== null && next !== "eraser");
    setHeld(next);
  }

  useEffect(() => {
    if (!held) return;
    const hide = window.setTimeout(() => setReturnCue(false), 1800);
    return () => window.clearTimeout(hide);
  }, [held]);

  function clearTouchCue() {
    if (touchIntent.current) window.clearTimeout(touchIntent.current.timer);
    touchIntent.current = null;
    setTouchCue(null);
  }

  useEffect(() => () => window.clearTimeout(touchIntent.current?.timer), []);

  function beginTouchCue(event: PointerEvent<HTMLButtonElement>, key: string) {
    if (event.pointerType !== "touch" || !event.isPrimary || event.button !== 0 || held || flip.flipping) return;
    clearTouchCue();
    setTouchMoving(false);
    setHovered(null);
    setFocused(null);
    const { pointerId: id, clientX: x, clientY: y } = event;
    touchIntent.current = { id, x, y, timer: window.setTimeout(() => setTouchCue(key), 130) };
  }

  function finishFaceGesture(event: PointerEvent<HTMLDivElement>, canceled = false) {
    if (touchIntent.current?.id === event.pointerId) clearTouchCue();
    if (faceGesture.current !== event.pointerId) return;
    faceGesture.current = null;
    setTouchMoving(false);
    flip.up(event, canceled);
  }

  function wheelFlip(event: React.WheelEvent) {
    event.stopPropagation();
    const now = performance.now();
    if (held || event.ctrlKey || event.metaKey || flip.flipping || now - lastWheel.current < 600 || Math.abs(event.deltaY) <= Math.abs(event.deltaX) || Math.abs(wheelPx(event.deltaY, event.deltaMode, innerHeight)) < 18) return;
    lastWheel.current = now;
    manual();
    flip.turn(Math.sign(event.deltaY));
  }

  function down(event: PointerEvent<SVGSVGElement>) {
    if (!held || flip.flipping || pointer.current !== null || !event.isPrimary || event.button !== 0) return;
    const p = point(event);
    if (!p || !onBoard(p)) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    lastInk.current = { point: p, face: inkFace };
    marker.current?.setAttribute("data-writing", "");
    const room = useRoom.getState();
    if (held === "eraser") { room.setBoardDrawing(true); room.eraseBoardAt(p, inkFace); }
    else room.beginBoardStroke(p, held, inkFace);
    showMarker(p);
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    if (!held || flip.flipping || !event.isPrimary) return;
    if (pointer.current !== event.pointerId) {
      if (pointer.current === null && event.pointerType !== "touch") showMarker(point(event));
      return;
    }
    event.stopPropagation();
    const p = point(event);
    showMarker(p);
    if (!p) return;
    const prior = lastInk.current;
    if (!prior || prior.face !== inkFace) return stop(event.pointerId);
    lastInk.current = { point: p, face: prior.face };
    const store = useRoom.getState();
    const segment = clipBoardSegment(prior.point, p);
    if (!segment) {
      if (store.boardDrawing) store.setBoardDrawing(false);
      return;
    }
    const [entry, exit] = segment;
    if (held === "eraser") {
      store.eraseBoardAt(exit, prior.face, entry);
      return;
    }
    // Each trip outside the board ends the ink path. Re-entry begins at the
    // current edge, not the far-away exit of the previous stroke.
    if (!onBoard(prior.point) || !store.boardDrawing) store.beginBoardStroke(entry, held, prior.face);
    store.extendBoardStroke(exit);
    if (!onBoard(p)) store.setBoardDrawing(false);
  }

  function setBoardDetail(key: string | null) {
    whiteboardPose.detail = key;
    setDetail(key);
  }

  function manual() {
    stop();
    clearTouchCue();
    setHovered(null);
    setFocused(null);
    if (flip.side === "front") setBoardDetail(null);
  }

  function openDetail(key: string, keyboard: boolean) {
    if (held || flip.flipping || flip.side !== "front") return;
    stop();
    setHovered(null);
    setFocused(null);
    focusDetail.current = keyboard;
    setBoardDetail(key);
    flip.turn();
  }

  useEffect(() => {
    if (!entry || flip.flipping || !focusDetail.current) return;
    focusDetail.current = false;
    detailCard.current?.focus({ preventScroll: true });
  }, [entry, flip.flipping]);

  return (
    <div className="pointer-events-none relative h-full w-full" data-whiteboard-surface="physical" data-whiteboard-face={inkFace} data-whiteboard-moving={flip.flipping}
      onPointerDown={(event) => {
        if (event.pointerType === "touch" && !event.isPrimary && touchIntent.current) {
          setTouchMoving(true);
          clearTouchCue();
        }
        const target = event.target;
        if (held || flip.flipping || !event.isPrimary || event.button !== 0 || !(target instanceof Node) || !board.current?.contains(target)) return;
        skipFaceClick.current = false;
        faceGesture.current = event.pointerId;
        flip.down(event, true);
      }}
      onPointerMove={(event) => {
        const intent = touchIntent.current;
        if (intent?.id === event.pointerId && Math.hypot(event.clientX - intent.x, event.clientY - intent.y) >= 6) {
          setTouchMoving(true);
          clearTouchCue();
        }
        if (faceGesture.current === event.pointerId) flip.move(event, () => {
          skipFaceClick.current = true;
          manual();
        });
      }}
      onPointerUp={(event) => finishFaceGesture(event)}
      onPointerCancel={(event) => finishFaceGesture(event, true)}
      onPointerLeave={(event) => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) finishFaceGesture(event, true); }}
      onLostPointerCapture={(event) => { if (event.target === event.currentTarget) finishFaceGesture(event, true); }}>
      <div ref={board} className={cn("pointer-events-auto absolute inset-0 select-none touch-none outline-none", !held && "cursor-grab active:cursor-grabbing")} onWheel={wheelFlip} tabIndex={0} data-autofocus
        aria-label={flip.side === "front" ? "Career timeline" : detail ? "Career detail" : "Free drawing board"}
        inert={flip.flipping}>
        {flip.side === "front" ? BOARD_ENTRIES.map((item) => (
          <button key={item.key} type="button" aria-label={`${item.name} (${item.years}) ${item.role}`}
            disabled={!!held} onClick={(event) => { if (event.detail === 0 || !skipFaceClick.current) openDetail(item.key, event.detail === 0); }}
            onPointerEnter={(event) => { if (event.pointerType === "mouse" && event.buttons === 0 && !held && !flip.flipping) setHovered(item.key); }}
            onPointerLeave={() => setHovered((key) => key === item.key ? null : key)}
            onPointerDown={(event) => beginTouchCue(event, item.key)}
            onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) setFocused(item.key); }}
            onBlur={() => setFocused((key) => key === item.key ? null : key)}
            className="absolute rounded-sm outline-none forced-colors:focus-visible:outline-2"
            style={{ left: `${item.hit.x / BOARD_ART_WIDTH * 100}%`, top: `${item.hit.y / BOARD_ART_HEIGHT * 100}%`,
              width: `${item.hit.w / BOARD_ART_WIDTH * 100}%`, height: `${item.hit.h / BOARD_ART_HEIGHT * 100}%` }} />
        )) : entry && (
          <article ref={detailCard} tabIndex={-1} aria-label={entry.name} className="sr-only">
            <h2>{entry.name}</h2>
            <p>{entry.role} ({entry.years})</p>
            <ul>{entry.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>
          </article>
        )}
        <WhiteboardCareerCue item={touchCue ?? focused ?? hovered} enabled={!held && !touchMoving && !flip.flipping && flip.side === "front"} />
        <svg ref={ink} aria-hidden="true" data-board-ink data-cursor={held ? "marker" : undefined}
          viewBox={`0 0 ${BOARD_ART_WIDTH} ${BOARD_ART_HEIGHT}`} preserveAspectRatio="none"
          className={cn("absolute inset-0 h-full w-full overflow-hidden", held ? "touch-none cursor-none select-none" : "pointer-events-none")}
          onPointerDown={down} onPointerMove={move}
          onPointerLeave={() => showMarker(null)}
          onPointerUp={(e) => { if (pointer.current !== e.pointerId) return; stop(e.pointerId); if (held && !flip.flipping && e.pointerType !== "touch") showMarker(point(e)); }}
          onPointerCancel={(e) => stop(e.pointerId)}
          onContextMenu={(e) => held && e.preventDefault()}
          onLostPointerCapture={(e) => stop(e.pointerId)}>
          {held && <rect width="100%" height="100%" fill="transparent" />}
          {/* Diagnostic geometry only: the visible ink is painted onto the mesh. */}
          <g opacity={0} pointerEvents="none">
            {strokes.filter((stroke) => stroke.face === inkFace).map((stroke, i) => (
              <path key={i} data-board-stroke d={path(stroke)} fill="none" stroke={INKS[stroke.ink].stroke} strokeWidth="4.5" />
            ))}
          </g>
        </svg>

          {held && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 [clip-path:inset(0)]">
            {held === "eraser" ? (
            <svg ref={marker} aria-hidden="true" data-eraser-in-hand viewBox="0 0 70 34" width="70" height="34"
              style={{ visibility: "hidden", transformOrigin: "0px 26px" }}
              className="pointer-events-none absolute left-0 top-0 overflow-visible">
              <g transform="rotate(-20 0 26)">
                <rect x="-13" y="18" width="28" height="16" rx="4" fill="#313941" />
                <rect x="-13" y="14" width="28" height="14" rx="4" fill="#c6ccd0" stroke="#637281" />
              </g>
            </svg>
            ) : (
            <svg ref={marker} aria-hidden="true" data-marker-in-hand viewBox="0 0 70 34" width="70" height="34"
              style={{ visibility: "hidden", color: INKS[held].stroke, transformOrigin: "0px 26px" }}
              className="pointer-events-none absolute left-0 top-0 overflow-visible">
              <circle data-marker-tip cx="0" cy="26" r=".5" fill="none" />
              <g transform="rotate(-24 0 26)">
                <g data-marker-tail>
                  <rect x="31" y="17" width="34" height="18" rx="8" fill="#fafafa" stroke="#82939f" strokeWidth="1.5" />
                  <path d="M53 17h5a8 8 0 0 1 0 18h-5z" fill="currentColor" />
                </g>
                <path d="M0 26l10-5v10z" fill="currentColor" />
                <path d="M9 21h10v10H9z" fill="#283442" />
                <path d="M39 17H23a8 8 0 0 0-8 8v2a8 8 0 0 0 8 8h16" fill="#fafafa" stroke="#82939f" strokeWidth="1.5" />
                <path d="M24 22h13" stroke="#dae1e6" strokeWidth="2" strokeLinecap="round" />
                <path d="M25 29h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".75" />
              </g>
            </svg>
            )}
            </div>
          )}

      </div>
      {(["left", "right"] as const).map((edge) => (
        <button key={edge} type="button" aria-label={flip.side === "front" ? `Flip whiteboard from ${edge} edge` : `Return to front from ${edge} edge`}
          data-board-grip={edge}
          className={cn("group absolute top-0 bottom-0 z-20 flex w-7 touch-none items-center justify-center rounded-md outline-none focus-visible:outline-2 focus-visible:outline-[#204ca0]", held ? "pointer-events-none" : "pointer-events-auto")}
          style={edge === "left" ? { left: "var(--board-grip-left, 0px)" } : { right: "var(--board-grip-right, 0px)" }}
          onPointerDown={(e) => { skipGripClick.current = false; manual(); flip.down(e); }}
          onPointerMove={(event) => flip.move(event)}
          onPointerUp={(e) => { skipGripClick.current = flip.up(e); }}
          onPointerCancel={(e) => { if (flip.up(e, true)) skipGripClick.current = true; }}
          onLostPointerCapture={(e) => { if (flip.up(e, true)) skipGripClick.current = true; }}
          onClick={(e) => { e.stopPropagation(); if (!skipGripClick.current || e.detail === 0) { manual(); flip.turn(); } skipGripClick.current = false; }}
          onWheel={wheelFlip}>
          <span aria-hidden className="h-9 w-2 rounded-full bg-[#8cb0c7] opacity-0 group-hover:opacity-75 group-focus-visible:opacity-75" />
        </button>
      ))}
      <div data-board-fixed-tray role="group" aria-label="Physical whiteboard markers" className="pointer-events-none absolute inset-0">
        <button type="button" aria-label="Whiteboard eraser" aria-pressed={held === "eraser"}
          title={held === "eraser" ? "Return eraser to tray" : "Pick up eraser"}
          data-board-eraser data-eraser-tray={held === "eraser" ? "empty" : "holding"}
          onClick={() => pick("eraser")}
          className="pointer-events-auto absolute z-10 size-10 -translate-x-1/2 -translate-y-1/2 rounded-md outline-none focus-visible:outline-2 focus-visible:outline-[#204ca0]"
          style={{ left: "var(--board-marker-eraser-x)", top: "var(--board-marker-eraser-y)" }}>
          {held === "eraser" && <span aria-hidden className="pointer-events-none absolute inset-2 rounded border border-dashed border-white/75" />}
        </button>
        {BOARD_MARKERS.map(({ ink: inkColor }) => (
          <button key={inkColor} type="button"
            aria-label={held === inkColor || (!held && inkColor === "blue") ? "Whiteboard marker" : `${INKS[inkColor].name} ink`}
            aria-pressed={held === inkColor} data-physical-marker={inkColor} data-marker-tray={held === inkColor ? "empty" : "holding"}
            title={held === inkColor ? `Return ${INKS[inkColor].name.toLowerCase()} marker to tray` : `Pick up ${INKS[inkColor].name.toLowerCase()} marker`}
            onClick={() => pick(inkColor)}
            className="pointer-events-auto absolute z-10 size-10 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:outline-2 focus-visible:outline-[#204ca0]"
            style={{ left: `var(--board-marker-${inkColor}-x)`, top: `var(--board-marker-${inkColor}-y)` }}>
            {held === inkColor && (
              <span aria-hidden="true" data-board-return-slot
                className="pointer-events-none absolute left-1/2 top-1/2 block h-7 w-9 -translate-x-1/2 -translate-y-1/2 rounded-md border border-dashed border-white/75 bg-white/10"
                style={{ outline: `1px solid ${INKS[inkColor].stroke}` }} />
            )}
            {held === inkColor && returnCue && (
              <span aria-hidden="true" data-board-return-cue
                className="pointer-events-none absolute left-1/2 top-1/2 block h-7 w-9 -translate-x-1/2 -translate-y-1/2 rounded-md border-2 border-white/90 bg-white/20 shadow-[0_0_9px_2px_#204ca0a6] motion-safe:animate-pulse"
                style={{ outline: `2px solid ${INKS[inkColor].stroke}` }} />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
