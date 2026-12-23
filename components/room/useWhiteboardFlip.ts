"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { whiteboardFace, whiteboardPose, whiteboardReadableAngle, whiteboardStop } from "./whiteboardFlip";

type Grip = { pointer: number; origin: number; current: number; start: number; lastAt: number; speed: number };

export function useWhiteboardFlip(resetAt: number) {
  const [side, setSide] = useState<"front" | "back">("front");
  const [flipping, setFlipping] = useState(false);
  const face = useRef<HTMLDivElement>(null);
  const angle = useRef(0);
  const sideRef = useRef<"front" | "back">("front");
  const grip = useRef<Grip | null>(null);
  const raf = useRef(0);

  function render(next: number) {
    angle.current = next;
    whiteboardPose.angle = next;
    const readable = whiteboardReadableAngle(next);
    if (face.current) face.current.style.transform = Math.abs(readable) < 0.0001 ? "none" : `perspective(950px) rotateX(${-readable}rad)`;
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

  function turn() {
    if (grip.current) return;
    settle((Math.round(angle.current / Math.PI) + 1) * Math.PI);
  }

  function down(event: PointerEvent<HTMLButtonElement>) {
    // Let a normal tap remain a normal accessible button activation.
    if (!event.isPrimary || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    cancelAnimationFrame(raf.current);
    grip.current = { pointer: event.pointerId, origin: event.clientY, current: event.clientY, start: angle.current, lastAt: performance.now(), speed: 0 };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const g = grip.current;
    if (!g || g.pointer !== event.pointerId) return;
    event.stopPropagation();
    const time = performance.now();
    const delta = event.clientY - g.origin;
    const dt = Math.max(10, time - g.lastAt);
    g.speed = g.speed * 0.3 + (event.clientY - g.current) * 22 / dt * 0.7;
    g.lastAt = time;
    g.current = event.clientY;
    if (Math.abs(delta) < 7 && !flipping) return;
    setFlipping(true);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) render(g.start + delta * 0.022);
  }

  function up(event: PointerEvent<HTMLButtonElement>, canceled = false) {
    const g = grip.current;
    if (!g || g.pointer !== event.pointerId) return false;
    event.stopPropagation();
    grip.current = null;
    const delta = event.clientY - g.origin;
    if (canceled) {
      settle(Math.round(g.start / Math.PI) * Math.PI);
      return true;
    }
    if (Math.abs(delta) < 7) {
      settle(Math.round(g.start / Math.PI) * Math.PI);
      return false;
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

  return { side, flipping, face, turn, down, move, up };
}
