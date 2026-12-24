"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { whiteboardFace, whiteboardPose, whiteboardStop } from "./whiteboardFlip";

type Grip = { pointer: number; origin: number; x: number; current: number; start: number; lastAt: number; speed: number; direct: boolean; dragging: boolean; capture: HTMLElement | null };

export function useWhiteboardFlip(resetAt: number) {
  const [side, setSide] = useState<"front" | "back">("front");
  const [flipping, setFlipping] = useState(false);
  const angle = useRef(0);
  const sideRef = useRef<"front" | "back">("front");
  const grip = useRef<Grip | null>(null);
  const raf = useRef(0);
  const targetAngle = useRef(0);

  const render = useCallback((next: number) => {
    angle.current = next;
    whiteboardPose.angle = next;
    const visible = whiteboardFace(next);
    if (visible !== sideRef.current) {
      sideRef.current = visible;
      setSide(visible);
    }
  }, []);

  const settle = useCallback((target: number, immediate = false) => {
    targetAngle.current = target;
    cancelAnimationFrame(raf.current);
    const from = angle.current;
    const distance = Math.abs(target - from);
    if (immediate || matchMedia("(prefers-reduced-motion: reduce)").matches || distance < 0.01) {
      render(target);
      setFlipping(false);
      return;
    }
    setFlipping(true);
    const start = performance.now();
    const duration = Math.min(1900, 380 + distance * 65);
    const tick = (time: number) => {
      const t = Math.min(1, (time - start) / duration);
      render(from + (target - from) * (1 - (1 - t) ** 3));
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else {
        render(target);
        setFlipping(false);
      }
    };
    raf.current = requestAnimationFrame(tick);
  }, [render]);

  function turn(direction = 1) {
    if (grip.current) return;
    settle((Math.round(angle.current / Math.PI) + direction) * Math.PI);
  }

  function down(event: PointerEvent<HTMLElement>, direct = false) {
    // Let a normal tap remain a normal accessible button activation.
    if (grip.current || !event.isPrimary || event.button !== 0 || (direct && flipping)) return;
    event.stopPropagation();
    if (!direct) event.currentTarget.setPointerCapture(event.pointerId);
    cancelAnimationFrame(raf.current);
    grip.current = { pointer: event.pointerId, origin: event.clientY, x: event.clientX, current: event.clientY, start: angle.current, lastAt: performance.now(), speed: 0, direct, dragging: false, capture: direct ? null : event.currentTarget };
  }

  function move(event: PointerEvent<HTMLElement>, onDrag?: () => void) {
    const g = grip.current;
    if (!g || g.pointer !== event.pointerId) return;
    event.stopPropagation();
    const time = performance.now();
    const delta = event.clientY - g.origin;
    if (!g.dragging) {
      if (Math.abs(delta) < 7 || (g.direct && Math.abs(delta) < Math.abs(event.clientX - g.x) * 1.15)) return;
      g.dragging = true;
      if (g.direct) {
        event.currentTarget.setPointerCapture(event.pointerId);
        g.capture = event.currentTarget;
      }
      onDrag?.();
    }
    const dt = Math.max(10, time - g.lastAt);
    g.speed = g.speed * 0.3 + (event.clientY - g.current) * 22 / dt * 0.7;
    g.lastAt = time;
    g.current = event.clientY;
    setFlipping(true);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) render(g.start + delta * 0.022);
  }

  const finish = useCallback((g: Grip, y: number, canceled: boolean) => {
    if (grip.current !== g) return false;
    grip.current = null;
    if (g.direct && !g.dragging) return false;
    const delta = y - g.origin;
    if (canceled) {
      settle(Math.round(g.start / Math.PI) * Math.PI, true);
      return true;
    }
    if (Math.abs(delta) < 7) {
      settle(Math.round(g.start / Math.PI) * Math.PI);
      return g.dragging;
    }
    if (g.direct) {
      settle(Math.round((g.start + delta * 0.022) / Math.PI) * Math.PI);
      return true;
    }
    const velocity = performance.now() - g.lastAt < 95 ? g.speed : 0;
    settle(whiteboardStop(g.start + delta * 0.022, g.start, velocity));
    return true;
  }, [settle]);

  function up(event: PointerEvent<HTMLElement>, canceled = false) {
    const g = grip.current;
    if (!g || g.pointer !== event.pointerId) return false;
    event.stopPropagation();
    return finish(g, event.clientY, canceled);
  }

  useEffect(() => {
    function pointerEnd(event: globalThis.PointerEvent) {
      const g = grip.current;
      if (!g || event.pointerId !== g.pointer) return;
      // A touch starts with implicit capture on the row beneath the finger.
      // Transferring it to the steady outer surface is normal, not a lost grip.
      if (event.type === "lostpointercapture" && event.target !== g.capture) return;
      // React's local release handlers own click suppression before this fallback.
      window.setTimeout(() => finish(g, event.clientY, event.type !== "pointerup"), 0);
    }
    const interrupt = () => {
      const g = grip.current;
      if (g) finish(g, g.current, true);
      else settle(targetAngle.current, true);
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") interrupt(); };
    window.addEventListener("pointerup", pointerEnd, true);
    window.addEventListener("pointercancel", pointerEnd, true);
    window.addEventListener("lostpointercapture", pointerEnd, true);
    window.addEventListener("blur", interrupt);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pointerup", pointerEnd, true);
      window.removeEventListener("pointercancel", pointerEnd, true);
      window.removeEventListener("lostpointercapture", pointerEnd, true);
      window.removeEventListener("blur", interrupt);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [finish, settle]);
  useEffect(() => {
    // The 3D scene always returns to the familiar face off-station.
    return () => {
      cancelAnimationFrame(raf.current);
      whiteboardPose.angle = 0;
    };
  }, []);

  useEffect(() => {
    cancelAnimationFrame(raf.current);
    grip.current = null;
    targetAngle.current = 0;
    render(0);
    setFlipping(false);
  }, [resetAt, render]);

  return { side, flipping, turn, down, move, up };
}
