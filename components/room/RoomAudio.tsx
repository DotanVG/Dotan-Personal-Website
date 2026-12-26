"use client";
import { useEffect, useRef, useState } from "react";
import { roomAudio } from "./audioManager";
import { RoomGlass } from "./RoomGlass";

/** Only visible in Overview; audio state persists while visiting another station. */
export function RoomAudio({ shown, discoActive }: { shown: boolean; discoActive: boolean }) {
  const [settings, setSettings] = useState({ volume: 0.68, muted: false });
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setSettings(roomAudio.mount());
    // Touch pointer-up is an activation event on iOS; mouse and keyboard can unlock earlier.
    const down = (e: PointerEvent) => { if (e.pointerType === "mouse" && e.isTrusted) roomAudio.unlock(); };
    const up = (e: PointerEvent) => { if (e.isTrusted) roomAudio.unlock(); };
    const key = (e: KeyboardEvent) => { if (e.isTrusted) roomAudio.unlock(); };
    const visibility = () => roomAudio.visibility(document.hidden);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("keydown", key, true);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("visibilitychange", visibility);
      roomAudio.dispose();
    };
  }, []);

  useEffect(() => {
    roomAudio.setDisco(discoActive);
  }, [discoActive]);

  function change(next: typeof settings) {
    setSettings(next);
    roomAudio.update(next);
    roomAudio.unlock();
  }

  if (!shown) return null;
  return (
    <div data-room-audio onKeyDown={(e) => {
      // The room's window arrow handler must not turn the camera while adjusting a slider.
      e.stopPropagation();
      if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    }} className="pointer-events-auto relative grid h-full w-full grid-cols-2 text-white">
      <div aria-hidden data-room-audio-plate className="pointer-events-none absolute inset-0 rounded-full border border-white/15 bg-black/45 shadow-2xl backdrop-blur-xl">
        <span aria-hidden className={`pointer-events-none absolute left-[7px] top-1/2 size-7 -translate-y-1/2 rounded-full transition-[background-color,box-shadow] motion-reduce:transition-none ${settings.muted ? "bg-[#3e414c]/80" : "bg-[#243656] shadow-[0_0_10px_rgba(90,150,255,0.55)]"}`} />
      </div>
      <button type="button" role="switch" aria-label="Room sound" aria-checked={!settings.muted}
        onClick={() => change({ ...settings, muted: !settings.muted })}
        className="relative grid min-h-11 min-w-11 place-items-center rounded-l-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 10v4h3l4 4V6L7 10H4z" />
          {settings.muted ? <path d="m15 10 5 5m0-5-5 5" /> : <path d="M15 9a4 4 0 0 1 0 6m3-8a7 7 0 0 1 0 10" />}
        </svg>
      </button>
      <button ref={trigger} type="button" data-glass-host="" aria-label="Room sound settings" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="relative grid min-h-11 min-w-11 place-items-center rounded-r-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        <RoomGlass />
        <svg aria-hidden viewBox="0 0 16 16" className="relative size-3.5" fill="currentColor">
          <circle cx="4" cy="8" r="1" /><circle cx="8" cy="8" r="1" /><circle cx="12" cy="8" r="1" />
        </svg>
      </button>
      {open && (
        <div data-glass-host="" className="room-glass absolute right-0 top-full mt-2 flex w-44 min-[360px]:w-48 flex-col rounded-2xl px-3 py-2 text-xs text-white">
          <RoomGlass kind="panel" />
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={settings.muted} onChange={(e) => change({ ...settings, muted: e.target.checked })} />
            Mute room sounds
          </label>
          <label className="flex min-h-11 items-center gap-2">
            Volume
            <input className="min-w-0 flex-1 accent-white" type="range" min="0" max="100" value={Math.round(settings.volume * 100)}
              onChange={(e) => change({ ...settings, volume: Number(e.target.value) / 100 })} />
          </label>
        </div>
      )}
    </div>
  );
}
