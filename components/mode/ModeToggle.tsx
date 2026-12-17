"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useApp } from "@/lib/store";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/cn";

const MODES = ["clean", "explore"] as const;
type Mode = (typeof MODES)[number];

export function ModeToggle({ className }: { className?: string }) {
  const mode = useApp((s) => s.mode);
  const setMode = useApp((s) => s.setMode);
  const prefetched = useRef(false);
  const railId = useId();
  const [drag, setDrag] = useState<number | null>(null);
  const [pending, setPending] = useState<Mode | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number; sliding: boolean } | null>(null);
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
    if (!p.sliding && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 7) return;
    if (!p.sliding) {
      p.sliding = true;
      // Keep tracking as the finger leaves the header and moves down the page.
      e.currentTarget.setPointerCapture(e.pointerId);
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
    if (e.clientY > (window.visualViewport?.height ?? window.innerHeight) / 2) return;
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
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sliding: false };
        warm();
      }}
      onPointerMove={move}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
      onLostPointerCapture={(e) => {
        // Ignore implicit capture moving from the touched button to the rail.
        if (e.target === e.currentTarget) end(e, false);
      }}
      className={cn("room-rail mode-glass-rail", className)}
    >
      <span aria-hidden className="mode-glass-track room-glass pointer-events-none absolute inset-0 rounded-full" />
      <span
        aria-hidden
        className="room-lens mode-glass-lens w-1/2"
        style={{ "--i": (pending ?? mode) === "explore" ? 1 : 0, "--x": `${drag ?? 0}px` } as CSSProperties}
      >
        {/* CSS material only: refraction samples the header and can ghost the labels on iOS. */}
        <span className="room-lens-skin" />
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
