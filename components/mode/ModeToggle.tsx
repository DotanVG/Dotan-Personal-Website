"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useApp } from "@/lib/store";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/cn";

// The portal closes at 870 ms. This only covers a missing/interrupted animationend.
const EXPLORE_EXIT_FALLBACK_MS = 950;
const MODES = ["clean", "explore"] as const;
type Mode = (typeof MODES)[number];

export function ModeToggle({ className }: { className?: string }) {
  const mode = useApp((s) => s.mode);
  const prefetched = useRef(false);
  const railId = useId();
  const [drag, setDrag] = useState<number | null>(null);
  const [pending, setPending] = useState<Mode | null>(null);
  const cancelDeparture = useRef<(() => void) | null>(null);
  const committing = useRef(false);
  const pointer = useRef<{ id: number; x: number; y: number; sliding: boolean } | null>(null);
  const releasedDrag = useRef(false);

  useEffect(() => {
    function reset() {
      cancelDeparture.current?.();
      cancelDeparture.current = null;
      committing.current = false;
      document.documentElement.removeAttribute("data-dv-entering-explore");
    }
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      reset();
      setPending(null);
      setDrag(null);
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pageshow", restored);
      reset();
    };
  }, []);

  function warm() {
    if (mode !== "clean" || prefetched.current) return;
    prefetched.current = true;
    void import("@/components/room/RoomScene").catch(() => undefined);
  }

  function setTo(next: Mode) {
    if (next === mode || committing.current) return;
    // Hold the requested side while the old document can still paint. Clean
    // has no portal delay, but the destination response can still take time.
    committing.current = true;
    setPending(next);
    trackEvent("mode_toggle", { to: next });
    const url = new URL(window.location.href);
    if (next === "explore") {
      warm(); // Also covers assistive activation without pointer or focus events.
      url.searchParams.set("mode", "explore");
      const pet = document.querySelector("[data-mini-dotan] button[aria-label='Contact Dotan']:not([data-ghost])");
      const rim = pet?.querySelector<HTMLElement>("[data-mini-dotan-exit-rim]");
      const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (!pet?.getClientRects().length || !rim || motion.matches || document.hidden) {
        window.location.assign(url.toString());
      } else {
        let done = false;
        let exitAnimation = "";
        const cleanup = () => {
          window.clearTimeout(fallback);
          rim.removeEventListener("animationend", onAnimationEnd);
          motion.removeEventListener("change", onMotion);
          document.removeEventListener("visibilitychange", onVisibility);
        };
        const go = () => {
          if (done) return;
          done = true;
          cleanup();
          cancelDeparture.current = null;
          window.location.assign(url.toString());
        };
        const onAnimationEnd = (event: AnimationEvent) => {
          // Do not let a queued end from the dock or a pseudo-element finish Explore.
          if (event.target === rim && !event.pseudoElement && event.animationName === exitAnimation) go();
        };
        const onVisibility = () => { if (document.hidden) go(); };
        const onMotion = () => { if (motion.matches) go(); };
        const fallback = window.setTimeout(go, EXPLORE_EXIT_FALLBACK_MS);
        cancelDeparture.current = cleanup;
        rim.addEventListener("animationend", onAnimationEnd);
        motion.addEventListener("change", onMotion);
        document.addEventListener("visibilitychange", onVisibility);
        document.documentElement.setAttribute("data-dv-entering-explore", "");
        exitAnimation = getComputedStyle(rim).animationName;
      }
      return;
    }
    url.searchParams.delete("mode");
    url.hash = "";
    window.location.assign(url.toString());
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const p = pointer.current;
    if (!p || p.id !== e.pointerId) return;
    if (!p.sliding && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 7) return;
    if (!p.sliding) {
      p.sliding = true;
      if (e.pointerType === "mouse") warm(); // A drag starting on Clean can still head for Explore.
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
      data-sliding={drag !== null && !pending || undefined}
      data-mode-pending={pending ?? undefined}
      aria-busy={pending !== null || undefined}
      onPointerDown={(e) => {
        if (committing.current || !e.isPrimary || e.button !== 0) return;
        releasedDrag.current = false;
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sliding: false };
        if (e.pointerType !== "mouse") warm(); // Keep touch downloads off the swipe move.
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
        style={{ "--i": (pending ?? mode) === "explore" ? 1 : 0, "--x": drag === null ? undefined : `${drag}px` } as CSSProperties}
      >
        {/* CSS material only: refraction samples the header and can ghost the labels on iOS. */}
        <span className="room-lens-skin" />
      </span>
      {MODES.map((opt) => (
        <button
          key={opt}
          type="button"
          onPointerEnter={opt === "explore" ? warm : undefined}
          onPointerDown={opt === "explore" ? warm : undefined}
          onFocus={opt === "explore" ? warm : undefined}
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
