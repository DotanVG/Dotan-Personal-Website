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
      <div className="flex shrink-0 items-center justify-end border-t border-[#a7b0ac] bg-[#dce1df] px-1">
        <button type="button" aria-label="Whiteboard marker" aria-pressed={armed}
          onClick={() => { stop(); setArmed((v) => !v); }}
          className={cn("min-h-11 min-w-11 rounded px-3 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px]", armed ? "bg-[#204ca0] text-white" : "text-[#204080] hover:bg-[#c5d2df]")}
        >
          {armed ? "Put marker down" : "Pick up marker"}
        </button>
      </div>
    </div>
  );
}