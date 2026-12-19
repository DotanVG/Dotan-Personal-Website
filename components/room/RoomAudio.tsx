"use client";
import { useEffect, useRef, useState } from "react";
import { roomAudio } from "./audioManager";
import { RoomGlass } from "./RoomGlass";

/** Only visible in Overview; audio state persists while visiting another station. */
export function RoomAudio({ shown, offset, discoActive }: { shown: boolean; offset: boolean; discoActive: boolean }) {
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
    }} className="absolute top-[max(12px,env(safe-area-inset-top))] z-30 flex max-w-[min(15rem,90vw)] flex-col items-end gap-1.5"
      style={{ right: offset ? "calc(max(12px, env(safe-area-inset-right)) + 50px)" : "max(12px, env(safe-area-inset-right))" }}>
      <button ref={trigger} type="button" data-glass-host="" className="room-chip room-glass min-h-11 gap-1.5" aria-label="Room sound settings" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <RoomGlass />
        <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 10v4h3l4 4V6L7 10H4z" />
          {settings.muted ? <path d="m15 10 5 5m0-5-5 5" /> : <path d="M15 9a4 4 0 0 1 0 6m3-8a7 7 0 0 1 0 10" />}
        </svg>
        Sound
      </button>
      {open && (
        <div data-glass-host="" className="room-glass flex w-48 flex-col rounded-2xl px-3 py-2 text-xs text-white">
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
