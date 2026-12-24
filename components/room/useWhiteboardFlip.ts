"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { whiteboardFace, whiteboardPose, whiteboardStop } from "./whiteboardFlip";

type Grip = { pointer: number; origin: number; x: number; current: number; start: number; lastAt: number; speed: number; direct: boolean; dragging: boolean };

export function useWhiteboardFlip(resetAt: number) {
  const [side, setSide] = useState<"front" | "back">("front");
  const [flipping, setFlipping] = useState(false);
  const angle = useRef(0);
  const sideRef = useRef<"front" | "back">("front");
  const grip = useRef<Grip | null>(null);
  const raf = useRef(0);

  function render(next: number) {
    angle.current = next;
    whiteboardPose.angle = next;
    const visible = whiteboardFace(next);
    if (visible !== sideRef.current) {
      sideRef.current = visible;
      setSide(visible);
    }
  }

  function settle(target: number) {
    cancelAnimationFrame(raf.current);
    const from = angle.current;
    const distance = Math.abs(target - from);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || distance < 0.01) {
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
  }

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
    grip.current = { pointer: event.pointerId, origin: event.clientY, x: event.clientX, current: event.clientY, start: angle.current, lastAt: performance.now(), speed: 0, direct, dragging: false };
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
      if (g.direct) event.currentTarget.setPointerCapture(event.pointerId);
      onDrag?.();
    }
    const dt = Math.max(10, time - g.lastAt);
    g.speed = g.speed * 0.3 + (event.clientY - g.current) * 22 / dt * 0.7;
    g.lastAt = time;
    g.current = event.clientY;
    setFlipping(true);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) render(g.start + delta * 0.022);
  }

  function up(event: PointerEvent<HTMLElement>, canceled = false) {
    const g = grip.current;
    if (!g || g.pointer !== event.pointerId) return false;
    event.stopPropagation();
    grip.current = null;
    const delta = event.clientY - g.origin;
    if (g.direct && !g.dragging) return false;
    if (canceled) {
      settle(Math.round(g.start / Math.PI) * Math.PI);
      return true;
    }
    if (Math.abs(delta) < 7) {
      settle(Math.round(g.start / Math.PI) * Math.PI);
      return false;
    }
    if (g.direct) {
      // A face drag follows the user's hand, with no inertial throw: release
      // always snaps to the closest straight side and never keeps it tilted.
      settle(Math.round((g.start + delta * 0.022) / Math.PI) * Math.PI);
      return true;
    }
    const velocity = performance.now() - g.lastAt < 95 ? g.speed : 0;
    settle(whiteboardStop(g.start + delta * 0.022, g.start, velocity));
    return true;
  }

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
    render(0);
    setFlipping(false);
  }, [resetAt]);

  return { side, flipping, turn, down, move, up };
}
