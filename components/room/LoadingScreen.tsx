"use client";

/** Lightweight loader: no JS timers, just a CSS spinner. */
export function LoadingScreen() {
  return (
    <div role="status" className="fixed inset-0 z-30 flex items-center justify-center bg-[#0b0908]" data-room-loading>
      <div className="flex flex-col items-center gap-5">
        <div aria-hidden className="size-10 animate-spin rounded-full border-2 border-white/15 border-t-[#ff4fa3]" style={{ animationDuration: "1.1s" }} />
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-white/60">Switching on the lights…</p>
      </div>
    </div>
  );
}
