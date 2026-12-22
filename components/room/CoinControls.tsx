"use client";

import { useEffect, useRef, type RefObject } from "react";
import { roomAudio } from "./audioManager";
import { useRoom } from "./roomStore";
import { dockPx } from "./stations";

export function CoinControls({ lower, move, target, background }: {
  lower: boolean; move: (lower: boolean) => void;
  target: RefObject<HTMLButtonElement | null>; background: RefObject<HTMLDivElement | null>;
}) {
  const hint = useRef<HTMLButtonElement>(null);
  const count = useRoom(s => s.settledCoins);
  const he = navigator.language.startsWith("he");
  const label = lower ? (he ? "חזרה למשחקים" : "Back to games") : (he ? "מתחת ללוח" : "Below deck");

  useEffect(() => {
    let start: { id: number; x: number; y: number } | null = null;
    const cancel = () => { start = null; };
    const down = (e: PointerEvent) => {
      cancel();
      // Leave the dock, joystick, buttons, game tiles and browser pinch entirely alone.
      if (!e.isPrimary || e.button !== 0 || (e.target !== background.current && e.target !== hint.current)) return;
      if (!lower && e.clientY < innerHeight - dockPx(innerHeight) - Math.max(110, innerHeight * 0.2)) return;
      start = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const distance = (start.y - e.clientY) * (lower ? -1 : 1);
      if (distance > Math.max(42, Math.abs(e.clientX - start.x) * 1.5)) move(!lower);
      cancel();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [lower, move, background]);

  return (
    <div lang={he ? "he" : "en"} dir={he ? "rtl" : "ltr"}>
      {lower && (
        <output className="absolute right-5 bottom-[96px] z-20 pointer-events-none font-mono text-xs text-white/80 [@media(max-height:499px)]:bottom-[72px]">
          {count > 0 && (he ? (count === 1 ? "מטבע אחד" : count + " מטבעות") : count + (count === 1 ? " coin" : " coins"))}
        </output>
      )}
      {lower && (
        <button ref={target} hidden type="button" aria-label={he ? "החזרת מטבע" : "Press coin return"}
          className="absolute z-20 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          onKeyDown={e => { if (e.repeat && e.key === "Enter") e.preventDefault(); }}
          onClick={() => {
            const { coins, setChanged } = useRoom.getState();
            coins.press();
            setChanged("coins", true);
            roomAudio.cabinet("latch");
          }} />
      )}
      <button ref={hint} type="button" onClick={() => move(!lower)}
        className="absolute bottom-[84px] left-3 z-20 min-h-11 rounded-full px-2 text-xs text-white/75 [touch-action:pinch-zoom] hover:text-white focus-visible:outline focus-visible:outline-white [@media(max-height:499px)]:bottom-[60px]">
        <span aria-hidden className="pointer-events-none">{lower ? "↑" : "⌃"} </span>{label}
      </button>
    </div>
  );
}
