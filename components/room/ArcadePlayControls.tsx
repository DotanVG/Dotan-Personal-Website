"use client";

import { useEffect, useRef, type CSSProperties, type PointerEvent } from "react";
import { IDLE, type ArcadeInput } from "./arcadeInput";

const targetClass = "pointer-events-auto absolute touch-none cursor-pointer rounded-full border-0 bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#3ae8ff]";

function target(i: number): CSSProperties {
  return {
    width: i === 0 ? "var(--cabinet-side-stick, 52px)" : "var(--cabinet-button-size, 44px)",
    height: i === 0 ? "var(--cabinet-side-stick, 52px)" : "var(--cabinet-side-button, 44px)",
    transform: `translate(var(--cabinet-x-${i}, 0px), var(--cabinet-y-${i}, 0px)) translate(-50%, -50%)`,
  };
}

const sideCap = "pointer-events-none absolute inset-0 grid place-items-center rounded-full border border-white/25 bg-[#12253b]/95 text-center text-xs font-bold text-cyan-100 opacity-[var(--cabinet-side-opacity,0)] shadow-lg";

export function ArcadePlayControls({ input, actionLabels }: { input: (value: ArcadeInput) => void; actionLabels: readonly [string, string, string, string] }) {
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const buttons = useRef(new Map<number, number>());
  const axes = useRef({ x: 0, y: 0 });
  const keys = useRef(new Set<string>());
  const latest = useRef(input);
  useEffect(() => { latest.current = input; }, [input]);
  function publish(extra = 0) {
    const x = Number(keys.current.has("ArrowRight")) - Number(keys.current.has("ArrowLeft"));
    const y = Number(keys.current.has("ArrowUp")) - Number(keys.current.has("ArrowDown"));
    const n = Math.max(1, Math.hypot(x, y));
    latest.current({ ...(stick.current ? axes.current : { x: x / n, y: y / n }),
      buttons: [...buttons.current.values()].reduce((mask, value) => mask | value, extra) });
  }
  useEffect(() => {
    const clear = () => {
      stick.current = null;
      axes.current = { x: 0, y: 0 };
      buttons.current.clear();
      keys.current.clear();
      latest.current(IDLE);
    };
    const hidden = () => { if (document.hidden) clear(); };
    window.addEventListener("blur", clear);
    window.addEventListener("pagehide", clear);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("blur", clear);
      window.removeEventListener("pagehide", clear);
      document.removeEventListener("visibilitychange", hidden);
      clear();
    };
  }, []);
  function stickEnd(e: PointerEvent<HTMLButtonElement>) {
    if (stick.current?.id !== e.pointerId) return;
    stick.current = null;
    axes.current = { x: 0, y: 0 };
    publish();
  }
  function buttonEnd(e: PointerEvent<HTMLButtonElement>) {
    if (buttons.current.delete(e.pointerId)) publish();
  }
  return (
    <div className="pointer-events-none absolute inset-0 z-10 [visibility:var(--cabinet-controls-visible,hidden)]" role="group" aria-label="In-game cabinet controls">
      <button type="button" data-play-joystick className={targetClass} style={target(0)} aria-label="Move with the arcade joystick"
        onPointerDown={(e) => {
          if (stick.current || e.button !== 0) return;
          e.preventDefault(); // Play does not steal focus from the iframe.
          e.currentTarget.setPointerCapture(e.pointerId);
          stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const start = stick.current;
          if (start?.id !== e.pointerId) return;
          const x = e.clientX - start.x, y = start.y - e.clientY;
          const magnitude = Math.hypot(x, y);
          const scale = magnitude > 6 ? Math.min(1, (magnitude - 6) / 26) / magnitude : 0;
          axes.current = { x: x * scale, y: y * scale };
          publish();
        }}
        onPointerUp={stickEnd} onPointerCancel={stickEnd} onLostPointerCapture={stickEnd}
        onKeyDown={(e) => { if (e.key.startsWith("Arrow")) { e.preventDefault(); keys.current.add(e.key); publish(); } }}
        onKeyUp={(e) => { if (keys.current.delete(e.key)) publish(); }}
        onBlur={() => { keys.current.clear(); publish(); }}
      ><span aria-hidden className={sideCap}>✥</span></button>
      {actionLabels.map((label, i) => (
        <button key={i} type="button" data-play-button={i + 1} className={targetClass} style={target(i + 1)}
          aria-label={label} title={label}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            buttons.current.set(e.pointerId, 1 << i);
            publish();
          }}
          onPointerUp={buttonEnd} onPointerCancel={buttonEnd} onLostPointerCapture={buttonEnd}
          onClick={(e) => { if (e.detail === 0) { publish(1 << i); publish(); } }}
        ><span aria-hidden className={sideCap}>{label.includes(" / Z") ? "Z" : label.includes(" / X") ? "X" : label.split(" ")[0]}</span></button>
      ))}
    </div>
  );
}
