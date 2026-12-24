"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useRoom, type BoardInk, type BoardPoint, type BoardStroke } from "./roomStore";
import { useWhiteboardFlip } from "./useWhiteboardFlip";

const INKS = {
  blue: { name: "Blue", stroke: "#204ca0" },
  black: { name: "Black", stroke: "#202127" },
  red: { name: "Red", stroke: "#b52535" },
} satisfies Record<BoardInk, { name: string; stroke: string }>;
const COLORS = ["blue", "black", "red"] as const;

/** CSS px inside the scrolling content, so ink keeps its size and place when the board resizes. */
function point(event: PointerEvent<SVGSVGElement>, board: HTMLDivElement | null): BoardPoint | null {
  const visible = board?.getBoundingClientRect();
  if (!visible || event.clientX < visible.left || event.clientX > visible.right || event.clientY < visible.top || event.clientY > visible.bottom) return null;
  const r = event.currentTarget.getBoundingClientRect();
  const x = event.clientX - r.left;
  const y = event.clientY - r.top;
  return !r.width || !r.height || x < 0 || y < 0 || x > r.width || y > r.height ? null : [x, y];
}

function path(stroke: BoardStroke) {
  const [first, ...rest] = stroke.points;
  if (!first) return "";
  return "M" + first.join(",") + (rest.length ? "L" + rest.map((p) => p.join(",")).join(" ") : "l.01,0");
}

type FaceContent = (face: "front" | "back", detail: string | null, openDetail: (key: string) => void) => ReactNode;

export function WhiteboardMarker({ children, className }: { children: FaceContent; className: string }) {
  const [armed, setArmed] = useState(false);
  const [color, setColor] = useState<BoardInk>("blue");
  const pointer = useRef<number | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const ink = useRef<SVGSVGElement>(null);
  const marker = useRef<SVGSVGElement>(null);
  const strokes = useRoom((s) => s.boardStrokes);
  const resetAt = useRoom((s) => s.resetAt);
  const flip = useWhiteboardFlip(resetAt);
  const [detail, setDetail] = useState<string | null>(null);
  const skipGripClick = useRef(false);
  const lastWheel = useRef(-Infinity);
  const inkFace = flip.side === "front" ? "front" : detail ? `detail:${detail}` : "blank";

  useEffect(() => {
    if (board.current) board.current.scrollTop = 0;
  }, [flip.side, detail]);

  // Move only the overlay, independently of React's stroke history updates.
  function showMarker(p: BoardPoint | null) {
    const node = marker.current;
    if (!node) return;
    node.style.visibility = p ? "visible" : "hidden";
    if (!p || !board.current) return;
    // Flip the body inward near an edge without moving the tip.
    const { clientWidth, scrollTop } = board.current;
    const side = p[0] > clientWidth - 69 ? -1 : 1;
    const up = p[1] - scrollTop < 27 ? -1 : 1;
    node.style.transform = `translate(${p[0]}px, ${p[1] - 26}px) scale(${side}, ${up})`;
  }

  function stop(pointerId?: number) {
    if (pointerId !== undefined && pointer.current !== pointerId) return;
    showMarker(null);
    marker.current?.removeAttribute("data-writing");
    if (pointer.current === null) return;
    pointer.current = null;
    useRoom.getState().setBoardDrawing(false);
  }

  useEffect(() => () => { useRoom.getState().setBoardDrawing(false); }, []);

  // Once a touch stroke has begun the finger must not also scroll (React's touch handlers are passive).
  useEffect(() => {
    const svg = ink.current;
    const block = (e: TouchEvent) => { if (pointer.current !== null) e.preventDefault(); };
    svg?.addEventListener("touchmove", block, { passive: false });
    return () => svg?.removeEventListener("touchmove", block);
  }, []);

  function begin(svg: SVGSVGElement, pointerId: number, p: BoardPoint, inkColor: BoardInk) {
    svg.setPointerCapture(pointerId);
    pointer.current = pointerId;
    marker.current?.setAttribute("data-writing", "");
    useRoom.getState().beginBoardStroke(p, inkColor, inkFace);
    showMarker(p);
  }

  function down(event: PointerEvent<SVGSVGElement>) {
    if (!armed || flip.flipping || pointer.current !== null || !event.isPrimary || event.button !== 0) return;
    const p = point(event, board.current);
    if (!p) return;
    event.preventDefault();
    event.stopPropagation();
    begin(event.currentTarget, event.pointerId, p, color);
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    if (!armed || !event.isPrimary) return;
    if (pointer.current !== event.pointerId) {
      if (pointer.current === null && event.pointerType !== "touch") showMarker(point(event, board.current));
      return;
    }
    event.stopPropagation();
    const p = point(event, board.current);
    showMarker(p);
    if (p) useRoom.getState().extendBoardStroke(p);
  }

  function manual() {
    stop();
    if (flip.side === "front") setDetail(null);
  }

  function openDetail(key: string) {
    if (flip.flipping || flip.side !== "front") return;
    stop();
    setDetail(key);
    flip.turn();
  }

  return (
    <div className={cn("relative flex h-full w-full flex-col text-[#1b1d22]", className)} data-whiteboard-face={inkFace} data-whiteboard-moving={flip.flipping}>
      <div className="relative min-h-0 flex-1">
        <div ref={flip.face} className="absolute inset-0 flex overflow-hidden rounded-[0.6%] border border-[#9da4a1] bg-gradient-to-br from-[#fbfbf8] to-[#eceee9] shadow-[0_0_0_2px_#d1d7d7,0_0_0_3px_#707c7c] will-change-transform" inert={flip.flipping}>
      <div ref={board} className={cn("room-board min-h-0 flex-1 overflow-y-auto", armed && "touch-none")} tabIndex={0} data-autofocus aria-label={flip.side === "front" ? "Career timeline" : detail ? "Career detail" : "Free drawing board"}>
        <div className="relative min-h-full overflow-hidden px-[3%] py-[2.5%]">
          {children(flip.side, detail, openDetail)}
          <svg
            ref={ink}
            aria-hidden="true"
            data-board-ink
            data-cursor={armed ? "marker" : undefined}
            className={cn("absolute inset-0 h-full w-full overflow-hidden", armed ? "touch-none cursor-none select-none" : "pointer-events-none")}
            onPointerDown={down}
            onPointerMove={move}
            onPointerLeave={() => { if (pointer.current === null) showMarker(null); }}
            onPointerUp={(e) => { stop(e.pointerId); if (armed && e.pointerType !== "touch") showMarker(point(e, board.current)); }}
            onPointerCancel={(e) => stop(e.pointerId)}
            onContextMenu={(e) => armed && e.preventDefault()}
            onLostPointerCapture={(e) => stop(e.pointerId)}
          >
            {armed && <rect width="100%" height="100%" fill="transparent" />}
            {strokes.filter((stroke) => stroke.face === inkFace).map((stroke, i) => (
              <path key={i} data-board-stroke d={path(stroke)} fill="none" stroke={INKS[stroke.ink].stroke} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {armed && (
            <svg ref={marker} aria-hidden="true" data-marker-in-hand viewBox="0 0 70 34" width="70" height="34"
              style={{ visibility: "hidden", color: INKS[color].stroke, transformOrigin: "0px 26px" }}
              className="pointer-events-none absolute left-0 top-0 z-10 overflow-visible drop-shadow-[0_2px_2px_#18202e66]">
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
      </div>
        </div>
        {(["left", "right"] as const).map((edge) => (
          <button key={edge} type="button" aria-label={flip.side === "front" ? `Flip whiteboard from ${edge} edge` : `Return to front from ${edge} edge`}
            data-board-grip={edge}
            className="group absolute top-0 bottom-0 z-20 flex w-6 touch-none items-center justify-center rounded-md outline-none focus-visible:outline-2 focus-visible:outline-[#204ca0]"
            style={edge === "left" ? { left: -18 } : { right: -18 }}
            onPointerDown={(e) => { skipGripClick.current = false; manual(); flip.down(e); }}
            onPointerMove={flip.move}
            onPointerUp={(e) => { skipGripClick.current = flip.up(e); }}
            onPointerCancel={(e) => { skipGripClick.current = flip.up(e, true); }}
            onClick={(e) => { e.stopPropagation(); if (!skipGripClick.current || e.detail === 0) { manual(); flip.turn(); } skipGripClick.current = false; }}
            onWheel={(e) => {
              e.stopPropagation();
              const now = performance.now();
              if (flip.flipping || now - lastWheel.current < 600 || Math.abs(e.deltaY) < 18) return;
              lastWheel.current = now;
              manual();
              flip.turn();
            }}>
            <span aria-hidden className="h-9 w-1.5 rounded-full border border-[#647274]/75 bg-gradient-to-r from-[#9aa4a5] to-[#d4dbd9] shadow-sm group-hover:from-[#56768b] group-hover:to-[#c1d8e5]" />
          </button>
        ))}
      </div>
      <div data-board-fixed-tray className="relative z-10 mx-auto flex w-max max-w-full shrink-0 items-center justify-center gap-1 rounded-b-md border border-[#a7b0ac] bg-gradient-to-b from-[#edf0ed] to-[#aeb9b8] px-2 shadow-[0_3px_4px_#26323555]">
        <div role="group" aria-label="Marker ink" className="ms-auto flex shrink-0">
          {COLORS.map((inkColor) => (
            <button key={inkColor} type="button" aria-label={`${INKS[inkColor].name} ink`} aria-pressed={color === inkColor}
              title={`${INKS[inkColor].name} ink`}
              onClick={() => { stop(); setColor(inkColor); }}
              className="grid size-11 place-items-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#204ca0]">
              <span aria-hidden className={cn("size-[18px] rounded-full shadow-sm", color === inkColor && "ring-2 ring-[#26384f] ring-offset-2 ring-offset-[#e7ebe8]")}
                style={{ background: INKS[inkColor].stroke }} />
            </button>
          ))}
        </div>
        <button type="button" aria-label="Whiteboard marker" aria-pressed={armed}
          data-marker-tray={armed ? "empty" : "holding"} title={armed ? "Return marker to tray" : "Pick up marker"}
          onClick={() => { stop(); setArmed((v) => !v); }}
          className="relative grid min-h-11 w-16 shrink-0 place-items-center rounded px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#204ca0]">
          <span aria-hidden className={cn("h-3 w-full rounded-full border bg-black/10",
            armed ? "border-dashed border-[#335479]" : "border-[#85908d]")}>
            {!armed && (
              <span className="relative block h-2.5 w-full rounded-full bg-gradient-to-b from-white to-[#dadcdd] shadow-[0_2px_3px_#26323555]">
                <span className="absolute inset-y-0 left-0 w-4 rounded-l-full" style={{ background: INKS[color].stroke }} />
                <span className="absolute inset-y-0 right-1 w-1 bg-[#526170]/60" />
              </span>
            )}
          </span>
        </button>
      </div>
    </div>
  );
}
