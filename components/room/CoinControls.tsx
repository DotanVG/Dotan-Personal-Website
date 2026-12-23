"use client";

import { useEffect, type RefObject } from "react";
import { roomAudio } from "./audioManager";
import { useRoom } from "./roomStore";
import { dockPx } from "./stations";
import { WHEEL_MIN, wheelPx, wheelStep, type WheelSum } from "./wheel";

export function CoinControls({ active, lower, move, exit, target, cabinetBottom, background, wheelActivity }: {
  active: boolean; lower: boolean; move: (lower: boolean) => void; exit: () => void;
  target: RefObject<HTMLButtonElement | null>; cabinetBottom: RefObject<HTMLButtonElement | null>; background: RefObject<HTMLDivElement | null>; wheelActivity: RefObject<number>;
}) {
  const he = navigator.language.startsWith("he");
  const label = he ? "מתחת לארקייד" : "Below deck";

  useEffect(() => {
    let start: { id: number; x: number; y: number; cabinet: boolean; moved: boolean } | null = null;
    const cancel = () => { start = null; };
    const down = (e: PointerEvent) => {
      cancel();
      // Leave the dock, joystick, buttons, game tiles and browser pinch entirely alone.
      const cabinet = e.target === cabinetBottom.current;
      if (!active || !e.isPrimary || e.button !== 0 || (!cabinet && e.target !== background.current)) return;
      if (!cabinet && !lower && e.clientY < innerHeight - dockPx(innerHeight) - Math.max(110, innerHeight * 0.2)) return;
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, cabinet, moved: false };
    };
    const drag = (e: PointerEvent) => {
      if (start && e.pointerId === start.id && e.pointerType === "mouse" && !(e.buttons & 1)) {
        cancel();
        return;
      }
      if (start && e.pointerId === start.id && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 10) start.moved = true;
    };
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const distance = start.y - e.clientY;
      const dx = Math.abs(e.clientX - start.x);
      const threshold = Math.max(42, dx * 1.5);
      if (distance > threshold) {
        if (lower) exit();
        else move(true);
      } else if (lower && distance < -threshold) move(false);
      else if (start.cabinet && !start.moved && dx < 10 && Math.abs(distance) < 10 && e.target === cabinetBottom.current) move(true);
      cancel();
    };
    let wheel: WheelSum = { sum: 0, at: -Infinity };
    const scroll = (e: WheelEvent) => {
      // Leave game controls, the dock and browser zoom alone.
      if (e.target !== cabinetBottom.current && e.target !== background.current) return;
      if (start || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey ||
        document.fullscreenElement || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const now = performance.now();
      const delta = wheelPx(e.deltaY, e.deltaMode, innerHeight);
      // Keep the same wheel burst locked across both camera moves. The room
      // shares this clock and keeps tracking momentum when the deck unmounts.
      if (now - wheelActivity.current < 400) {
        wheelActivity.current = now;
        e.preventDefault();
        return;
      }
      if (!active || (!lower && delta <= 0)) {
        wheel = { sum: 0, at: now };
        return;
      }
      e.preventDefault();
      wheel = wheelStep(wheel, delta, now);
      if (Math.abs(wheel.sum) >= WHEEL_MIN) {
        wheel = { sum: 0, at: now };
        wheelActivity.current = now;
        if (lower && delta > 0) exit();
        else move(!lower);
      }
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", drag, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("wheel", scroll, { capture: true, passive: false });
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", drag, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("wheel", scroll, true);
    };
  }, [active, lower, move, exit, cabinetBottom, background, wheelActivity]);

  if (!active) return null;

  return (
    <div lang={he ? "he" : "en"} dir={he ? "rtl" : "ltr"}>
      {lower && (
        <button ref={target} hidden type="button" aria-label={he ? "החזרת מטבע" : "Press coin return"}
          className="absolute z-20 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          aria-keyshortcuts="Escape ArrowDown ArrowUp"
          onKeyDown={e => {
            if (e.repeat && e.key === "Enter") e.preventDefault();
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) {
              if (e.key === "ArrowUp") exit();
              else move(false);
            }
          }}
          onClick={() => {
            const { coins, setChanged } = useRoom.getState();
            coins.press();
            setChanged("coins", true);
            roomAudio.cabinet("latch");
          }} />
      )}
      {!lower && (
        <button ref={cabinetBottom} hidden type="button" aria-label={label}
          onClick={(event) => { if (event.detail === 0) move(true); }}
          className="absolute z-[5] cursor-pointer touch-none border-0 bg-transparent focus-visible:bg-white/15" />
      )}
    </div>
  );
}
