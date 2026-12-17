"use client";

import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useApp } from "@/lib/store";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/cn";

const GlassLayer = dynamic(
  () => import("@/components/liquid-glass/glass-layer").then((m) => m.GlassLayer),
  { ssr: false },
);
const OPTICS = { bendMode: "bezel", zoom: 1.12, rimShine: 0.8, dispersion: 0.8, saturation: 1.2 } as const;
const MODES = ["clean", "explore"] as const;
type Mode = (typeof MODES)[number];

export function ModeToggle({ className }: { className?: string }) {
  const mode = useApp((s) => s.mode);
  const setMode = useApp((s) => s.setMode);
  const prefetched = useRef(false);
  const railId = useId();
  const [drag, setDrag] = useState<number | null>(null);
  const [pending, setPending] = useState<Mode | null>(null);
  const pointer = useRef<{ id: number; x: number; sliding: boolean } | null>(null);
  const releasedDrag = useRef(false);

  useEffect(() => {
    const restored = () => setPending(null);
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  function warm() {
    if (prefetched.current) return;
    prefetched.current = true;
    void import("@/components/room/RoomScene").catch(() => undefined);
  }

  function setTo(next: Mode) {
    if (next === mode || pending) return;
    trackEvent("mode_toggle", { to: next });
    const url = new URL(window.location.href);
    if (next === "explore") {
      setPending(next);
      url.searchParams.set("mode", "explore");
      window.location.assign(url.toString());
      return;
    }
    url.searchParams.delete("mode");
    window.history.replaceState({}, "", url.toString());
    setMode(next);
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const p = pointer.current;
    if (!p || p.id !== e.pointerId) return;
    if (!p.sliding && Math.abs(e.clientX - p.x) < 7) return;
    if (!p.sliding) {
      p.sliding = true;
      // Touch already has implicit capture on the pressed segment.
      if (e.pointerType === "mouse") e.currentTarget.setPointerCapture(e.pointerId);
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setDrag(Math.max(0, Math.min(rect.width / 2, e.clientX - rect.left - rect.width / 4)));
  }

  function end(e: PointerEvent<HTMLDivElement>, commit: boolean) {
    const p = pointer.current;
    if (!p || p.id !== e.pointerId) return;
    pointer.current = null;
    setDrag(null);
    if (!p.sliding) return;
    releasedDrag.current = true;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!commit) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientY < rect.top - 28 || e.clientY > rect.bottom + 28) return;
    setTo(e.clientX >= rect.left + rect.width / 2 ? "explore" : "clean");
  }

  return (
    <div
      role="group"
      aria-label="Site mode"
      id={railId}
      data-mode-glass=""
      data-sliding={drag !== null || undefined}
      onPointerEnter={warm}
      onFocus={warm}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        releasedDrag.current = false;
        pointer.current = { id: e.pointerId, x: e.clientX, sliding: false };
        warm();
      }}
      onPointerMove={move}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
      className={cn("room-rail mode-glass-rail", className)}
    >
      <span aria-hidden className="mode-glass-track room-glass pointer-events-none absolute inset-0 rounded-full" />
      <span
        aria-hidden
        className="room-lens mode-glass-lens w-1/2"
        style={{ "--i": (pending ?? mode) === "explore" ? 1 : 0, "--x": `${drag ?? 0}px` } as CSSProperties}
      >
        <span className="room-lens-skin" data-glass-host="">
          <GlassLayer material="clear" tint={0.06} optics={OPTICS} />
        </span>
      </span>
      {MODES.map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={(e) => {
            if (e.detail > 0 && releasedDrag.current) return;
            setTo(opt);
          }}
          aria-pressed={(pending ?? mode) === opt}
          className="mode-glass-segment relative z-10 min-w-0 rounded-full text-xs font-semibold capitalize"
        >
          {opt}
        </button>
      ))}
    </div>
  );
}
