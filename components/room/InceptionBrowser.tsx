"use client";

import { useEffect, useRef } from "react";

export default function InceptionBrowser({ onClose }: { onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    back.current?.focus({ preventScroll: true });
    function closeFromFrame(event: MessageEvent) {
      if (event.origin === window.location.origin &&
          event.source === frame.current?.contentWindow &&
          event.data === "man-cave-inception:close") onClose();
    }
    window.addEventListener("message", closeFromFrame);
    return () => window.removeEventListener("message", closeFromFrame);
  }, [onClose]);

  return (
    <section aria-label="Inception browser" className="flex h-full min-w-0 flex-col overflow-hidden bg-[#101419]">
      <div className="flex shrink-0 items-center gap-2 border-b border-white/15 px-2 py-1">
        <button ref={back} type="button" onClick={onClose} className="min-h-9 shrink-0 rounded border border-white/25 px-2 text-xs text-white hover:bg-white/15 focus-visible:outline focus-visible:outline-2">← Computer</button>
        <span className="min-w-0 flex-1 truncate text-center font-mono text-[11px] text-cyan-100">Inception</span>
        <button type="button" onClick={() => { if (frame.current) frame.current.src = "/inception?mode=explore"; }} className="min-h-9 shrink-0 rounded border border-cyan-200/30 px-2 text-xs text-cyan-50 hover:bg-cyan-300/20 focus-visible:outline focus-visible:outline-2">Man Cave ↗</button>
      </div>
      <iframe ref={frame} title="Dotan’s personal site inside the Man Cave" src="/inception" className="block min-h-0 w-full flex-1 border-0 bg-[#101419]" />
    </section>
  );
}
