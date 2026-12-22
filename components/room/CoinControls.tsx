"use client";

import { useEffect, type RefObject } from "react";
import { roomAudio } from "./audioManager";
import { useRoom } from "./roomStore";
import { dockPx } from "./stations";

export function CoinControls({ lower, move, target, cabinetBottom, background }: {
  lower: boolean; move: (lower: boolean) => void;
  target: RefObject<HTMLButtonElement | null>; cabinetBottom: RefObject<HTMLButtonElement | null>; background: RefObject<HTMLDivElement | null>;
}) {
  const count = useRoom(s => s.settledCoins);
  const he = navigator.language.startsWith("he");
  const label = lower ? (he ? "חזרה למשחקים" : "Back to games") : (he ? "מתחת ללוח" : "Below deck");

  useEffect(() => {
    let start: { id: number; x: number; y: number; cabinet: boolean; moved: boolean } | null = null;
    const cancel = () => { start = null; };
    const down = (e: PointerEvent) => {
      cancel();
      // Leave the dock, joystick, buttons, game tiles and browser pinch entirely alone.
      const cabinet = e.target === cabinetBottom.current;
      if (!e.isPrimary || e.button !== 0 || (!cabinet && e.target !== background.current)) return;
      if (!cabinet && !lower && e.clientY < innerHeight - dockPx(innerHeight) - Math.max(110, innerHeight * 0.2)) return;
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, cabinet, moved: false };
    };
    const drag = (e: PointerEvent) => {
      if (start && e.pointerId === start.id && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 10) start.moved = true;
    };
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const distance = (start.y - e.clientY) * (lower ? -1 : 1);
      const dx = Math.abs(e.clientX - start.x);
      if (distance > Math.max(42, dx * 1.5)) move(!lower);
      else if (start.cabinet && !start.moved && dx < 10 && Math.abs(distance) < 10 && e.target === cabinetBottom.current) move(true);
      cancel();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", drag, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", drag, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
    };
  }, [lower, move, cabinetBottom, background]);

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
      {lower ? (
        <button type="button" onClick={() => move(false)} aria-label={label}
          className="absolute bottom-[84px] left-3 z-20 grid size-11 place-items-center rounded-full text-white/75 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-white [@media(max-height:499px)]:bottom-[60px]">
          <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 15 6-6 6 6" /></svg>
        </button>
      ) : (
        <button ref={cabinetBottom} hidden type="button" aria-label={label}
          onClick={(event) => { if (event.detail === 0) move(true); }}
          className="absolute z-[5] cursor-pointer touch-none border-0 bg-transparent focus-visible:bg-white/15" />
      )}
    </div>
  );
}
