"use client";

import { useEffect, useRef } from "react";
import { useRoom } from "./roomStore";

export function RoomAttentionSweep({ target }: { target: "reset" | "rubik-close" }) {
  const shineRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = shineRef.current;
    if (!element) return;
    let timer: number | undefined;
    let animation: Animation | undefined;

    function shine() {
      if (document.hidden || useRoom.getState().dragging || !element?.animate) return;
      animation?.cancel();
      animation = element.animate(
        [
          { transform: "translateX(-100%)", opacity: 0 },
          { opacity: 0.85, offset: 0.28 },
          { opacity: 0.85, offset: 0.68 },
          { transform: "translateX(100%)", opacity: 0 },
        ],
        { duration: 520, easing: "ease-out" },
      );
    }

    function schedule() {
      window.clearTimeout(timer);
      if (document.hidden) {
        animation?.cancel();
        return;
      }
      timer = window.setTimeout(() => {
        shine();
        schedule();
      }, 5000 + Math.random() * 10000);
    }

    function firstShine() {
      if (!document.hidden && useRoom.getState().dragging) {
        timer = window.setTimeout(firstShine, 150);
        return;
      }
      shine();
      schedule();
    }

    // Let the button fade in, and wait for a held prop to be released.
    if (!document.hidden) timer = window.setTimeout(firstShine, 110);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      animation?.cancel();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, []);
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-full motion-reduce:hidden">
      <span
        ref={shineRef}
        data-room-reset-shine={target === "reset" ? "" : undefined}
        data-rubik-close-shine={target === "rubik-close" ? "" : undefined}
        className="absolute inset-0 bg-[linear-gradient(125deg,transparent_32%,rgba(195,226,255,0.48)_48%,rgba(255,255,255,0.65)_53%,transparent_66%)] opacity-0"
      />
    </span>
  );
}
