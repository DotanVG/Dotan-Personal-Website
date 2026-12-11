"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useRoom, type BoardPoint, type BoardStroke } from "./roomStore";

const SIZE = 1000;
const HOLD_MS = 250; // a finger must rest this long before it draws; a quicker swipe scrolls the board
const SLOP = 8; // px a resting finger may drift and still count as holding
function point(event: PointerEvent<SVGSVGElement>): BoardPoint | null {
  const r = event.currentTarget.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const x = (event.clientX - r.left) / r.width;
  const y = (event.clientY - r.top) / r.height;
  return x < 0 || y < 0 || x > 1 || y > 1 ? null : [Math.round(x * SIZE), Math.round(y * SIZE)];
}

function path(stroke: BoardStroke) {
  const [first, ...rest] = stroke;
  if (!first) return "";
  return "M" + first.join(",") + (rest.length ? "L" + rest.map((p) => p.join(",")).join(" ") : "l.01,0");
}

export function WhiteboardMarker({ children, className }: { children: ReactNode; className: string }) {
  const [armed, setArmed] = useState(false);
  const pointer = useRef<number | null>(null);
  const hold = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const ink = useRef<SVGSVGElement>(null);
  const strokes = useRoom((s) => s.boardStrokes);

  function stop(pointerId?: number) {
    if (hold.current && (pointerId === undefined || hold.current.id === pointerId)) {
      clearTimeout(hold.current.timer);
      hold.current = null;
    }
    if (pointer.current === null || (pointerId !== undefined && pointer.current !== pointerId)) return;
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

  function begin(svg: SVGSVGElement, pointerId: number, p: BoardPoint) {
    svg.setPointerCapture(pointerId);
    pointer.current = pointerId;
    useRoom.getState().beginBoardStroke(p);
  }

  function down(event: PointerEvent<SVGSVGElement>) {
    if (!armed || pointer.current !== null || !event.isPrimary || event.button !== 0) return;
    const p = point(event);
    if (!p) return;
    if (event.pointerType === "touch") {
      // Touch scrolls the board unless the finger rests first: press and hold, then draw.
      event.stopPropagation();
      const svg = event.currentTarget;
      const { pointerId, clientX: x, clientY: y } = event;
      hold.current = { id: pointerId, x, y, timer: window.setTimeout(() => { hold.current = null; begin(svg, pointerId, p); }, HOLD_MS) };
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    begin(event.currentTarget, event.pointerId, p);
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const h = hold.current;
    if (h?.id === event.pointerId) {
      if (Math.hypot(event.clientX - h.x, event.clientY - h.y) > SLOP) stop(event.pointerId); // a swipe: let it scroll
      return;
    }
    if (pointer.current !== event.pointerId) return;
    event.stopPropagation();
    const p = point(event);
    if (p) useRoom.getState().extendBoardStroke(p);
  }

  return (
    <div className={cn("flex h-full w-full flex-col overflow-hidden rounded-[0.6%] bg-gradient-to-br from-[#fbfbf8] to-[#eceee9] text-[#1b1d22]", className)}>
      <div className="room-board min-h-0 flex-1 overflow-y-auto" tabIndex={0} data-autofocus aria-label="Career timeline">
        <div className="relative min-h-full px-[3%] py-[2.5%]">
          {children}
          <svg
            ref={ink}
            aria-hidden="true"
            data-board-ink
            className={cn("absolute inset-0 h-full w-full overflow-hidden", armed ? "touch-pan-y cursor-crosshair select-none" : "pointer-events-none")}
            viewBox={["0", "0", SIZE, SIZE].join(" ")}
            preserveAspectRatio="none"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={(e) => stop(e.pointerId)}
            onPointerCancel={(e) => stop(e.pointerId)}
            onContextMenu={(e) => armed && e.preventDefault()}
            onLostPointerCapture={(e) => stop(e.pointerId)}
          >
            {armed && <rect width={SIZE} height={SIZE} fill="transparent" />}
            {strokes.map((stroke, i) => (
              <path key={i} data-board-stroke d={path(stroke)} fill="none" stroke="#204ca0" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
        </div>
      </div>
      <div className="relative flex shrink-0 items-center justify-end gap-2 border-t border-[#a7b0ac] bg-gradient-to-b from-[#edf0ed] to-[#c7cecc] px-2">
        <p aria-live="polite" className="min-w-0 text-xs text-[#253451]">
          {armed ? "Draw on the board (on touch, hold then draw) · tap the tray to return the marker" : "Tap the marker to draw"}
        </p>
        <button type="button" aria-label="Whiteboard marker" aria-pressed={armed}
          data-marker-tray={armed ? "empty" : "holding"} title={armed ? "Return marker to tray" : "Pick up marker"}
          onClick={() => { stop(); setArmed((v) => !v); }}
          className="relative grid min-h-11 w-20 shrink-0 place-items-center rounded px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#204ca0]">
          <span aria-hidden className={cn("h-3 w-full rounded-full border bg-black/10",
            armed ? "border-dashed border-[#335479]" : "border-[#85908d]")}>
            {!armed && (
              <span className="relative block h-2.5 w-full rounded-full bg-gradient-to-b from-white to-[#dadcdd] shadow-[0_2px_3px_#26323555]">
                <span className="absolute inset-y-0 left-0 w-4 rounded-l-full bg-gradient-to-b from-[#4474c4] to-[#173870]" />
                <span className="absolute inset-y-0 right-1 w-1 bg-[#526170]/60" />
              </span>
            )}
          </span>
        </button>
      </div>

    </div>
  );
}