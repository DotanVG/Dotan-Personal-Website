"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useRoom, type BoardInk, type BoardPoint, type BoardStroke } from "./roomStore";

const HOLD_MS = 250; // a finger must rest this long before it draws; a quicker swipe scrolls the board
const SLOP = 8; // px a resting finger may drift and still count as holding
const INKS = {
  blue: { name: "Blue", stroke: "#204ca0" },
  black: { name: "Black", stroke: "#202127" },
  red: { name: "Red", stroke: "#b52535" },
} satisfies Record<BoardInk, { name: string; stroke: string }>;
const COLORS = ["blue", "black", "red"] as const;

/** CSS px inside the scrolling content, so ink keeps its size and place when the board resizes. */
function point(event: PointerEvent<SVGSVGElement>): BoardPoint | null {
  const r = event.currentTarget.getBoundingClientRect();
  const x = event.clientX - r.left;
  const y = event.clientY - r.top;
  return !r.width || !r.height || x < 0 || y < 0 || x > r.width || y > r.height ? null : [Math.round(x), Math.round(y)];
}

function path(stroke: BoardStroke) {
  const [first, ...rest] = stroke.points;
  if (!first) return "";
  return "M" + first.join(",") + (rest.length ? "L" + rest.map((p) => p.join(",")).join(" ") : "l.01,0");
}

export function WhiteboardMarker({ children, className }: { children: ReactNode; className: string }) {
  const [armed, setArmed] = useState(false);
  const [color, setColor] = useState<BoardInk>("blue");
  const pointer = useRef<number | null>(null);
  const hold = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const ink = useRef<SVGSVGElement>(null);
  const marker = useRef<SVGSVGElement>(null);
  const strokes = useRoom((s) => s.boardStrokes);

  // Move only the overlay, independently of React's stroke history updates.
  function showMarker(p: BoardPoint | null) {
    const node = marker.current;
    if (!node) return;
    node.style.visibility = p ? "visible" : "hidden";
    if (p) node.style.transform = `translate(${p[0]}px, ${p[1] - 26}px)`;
  }

  function stop(pointerId?: number) {
    if (hold.current && (pointerId === undefined || hold.current.id === pointerId)) {
      clearTimeout(hold.current.timer);
      hold.current = null;
    }
    if (pointerId === undefined || pointer.current === pointerId) showMarker(null);
    if (pointer.current === null || (pointerId !== undefined && pointer.current !== pointerId)) return;
    pointer.current = null;
    useRoom.getState().setBoardDrawing(false);
  }

  useEffect(() => () => {
    if (hold.current) clearTimeout(hold.current.timer);
    useRoom.getState().setBoardDrawing(false);
  }, []);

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
    useRoom.getState().beginBoardStroke(p, inkColor);
    showMarker(p);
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
      hold.current = { id: pointerId, x, y, timer: window.setTimeout(() => { hold.current = null; begin(svg, pointerId, p, color); }, HOLD_MS) };
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    begin(event.currentTarget, event.pointerId, p, color);
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const h = hold.current;
    if (h?.id === event.pointerId) {
      if (Math.hypot(event.clientX - h.x, event.clientY - h.y) > SLOP) stop(event.pointerId); // a swipe: let it scroll
      return;
    }
    if (!armed || !event.isPrimary) return;
    if (pointer.current !== event.pointerId) {
      if (pointer.current === null && event.pointerType !== "touch") showMarker(point(event));
      return;
    }
    event.stopPropagation();
    const p = point(event);
    showMarker(p);
    if (p) useRoom.getState().extendBoardStroke(p);
  }

  return (
    <div className={cn("flex h-full w-full flex-col overflow-hidden rounded-[0.6%] bg-gradient-to-br from-[#fbfbf8] to-[#eceee9] text-[#1b1d22]", className)}>
      <div className="room-board min-h-0 flex-1 overflow-y-auto" tabIndex={0} data-autofocus aria-label="Career timeline">
        <div className="relative min-h-full overflow-hidden px-[3%] py-[2.5%]">
          {children}
          <svg
            ref={ink}
            aria-hidden="true"
            data-board-ink
            data-cursor={armed ? "marker" : undefined}
            className={cn("absolute inset-0 h-full w-full overflow-hidden", armed ? "touch-pan-y cursor-none select-none" : "pointer-events-none")}
            onPointerDown={down}
            onPointerMove={move}
            onPointerLeave={() => { if (pointer.current === null) showMarker(null); }}
            onPointerUp={(e) => { stop(e.pointerId); if (armed && e.pointerType !== "touch") showMarker(point(e)); }}
            onPointerCancel={(e) => stop(e.pointerId)}
            onContextMenu={(e) => armed && e.preventDefault()}
            onLostPointerCapture={(e) => stop(e.pointerId)}
          >
            {armed && <rect width="100%" height="100%" fill="transparent" />}
            {strokes.map((stroke, i) => (
              <path key={i} data-board-stroke d={path(stroke)} fill="none" stroke={INKS[stroke.ink].stroke} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {armed && (
            <svg ref={marker} aria-hidden="true" data-marker-in-hand viewBox="0 0 70 34" width="70" height="34"
              style={{ visibility: "hidden", color: INKS[color].stroke }}
              className="pointer-events-none absolute left-0 top-0 drop-shadow-[0_2px_2px_#18202e66]">
              <g transform="rotate(-24 1 26)">
                <path d="M1 26l10-5v10z" fill="currentColor" />
                <path d="M10 21h9v10h-9z" fill="#283442" />
                <rect x="15" y="17" width="49" height="18" rx="8" fill="#fafafa" stroke="#82939f" strokeWidth="1.5" />
                <path d="M52 17h5a8 8 0 0 1 0 18h-5z" fill="currentColor" />
                <path d="M24 22h20" stroke="#dae1e6" strokeWidth="2" strokeLinecap="round" />
                <path d="M25 29h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".75" />
              </g>
            </svg>
          )}
        </div>
      </div>
      <div className="relative flex shrink-0 items-center justify-between gap-1 border-t border-[#a7b0ac] bg-gradient-to-b from-[#edf0ed] to-[#c7cecc] px-2">
        <p aria-live="polite" className="min-w-0 overflow-hidden text-[10px] leading-tight text-[#253451] sm:text-xs">
          {armed ? "Hold to draw on touch. Tap the tray to return." : "Tap the marker to draw"}
        </p>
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
