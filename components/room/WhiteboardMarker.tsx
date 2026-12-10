"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useRoom, type BoardPoint, type BoardStroke } from "./roomStore";

const SIZE = 1000;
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
  const strokes = useRoom((s) => s.boardStrokes);

  function stop(pointerId?: number) {
    if (pointer.current === null || (pointerId !== undefined && pointer.current !== pointerId)) return;
    pointer.current = null;
    useRoom.getState().setBoardDrawing(false);
  }

  useEffect(() => () => { useRoom.getState().setBoardDrawing(false); }, []);

  function down(event: PointerEvent<SVGSVGElement>) {
    if (!armed || pointer.current !== null || !event.isPrimary || event.button !== 0) return;
    const p = point(event);
    if (!p) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    useRoom.getState().beginBoardStroke(p);
  }

  function move(event: PointerEvent<SVGSVGElement>) {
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
            aria-hidden="true"
            data-board-ink
            className={cn("absolute inset-0 h-full w-full overflow-hidden", armed ? "touch-none cursor-crosshair select-none" : "pointer-events-none")}
            viewBox={["0", "0", SIZE, SIZE].join(" ")}
            preserveAspectRatio="none"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={(e) => stop(e.pointerId)}
            onPointerCancel={(e) => stop(e.pointerId)}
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
          {armed ? "Draw on the board · tap the tray to return the marker" : "Tap the marker to draw"}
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