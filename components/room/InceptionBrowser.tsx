"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

export default function InceptionBrowser({ onClose }: { onClose: () => void }) {
  // Distinguish each explicitly opened document: browsers stop repeated
  // same-URL iframe ancestry after multiple identical levels.
  const layer = Number(new URLSearchParams(window.location.search).get("layer"));
  const nextLayer = Number.isSafeInteger(layer) && layer >= 1 ? layer + 1 : 1;
  const source = "/inception?layer=" + nextLayer;
  const frame = useRef<HTMLIFrameElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = viewport.current;
    const player = frame.current;
    if (!container || !player) return;
    // A monitor inside a phone monitor can be narrower than a phone. Scale a
    // normal responsive document instead of clipping a sub-phone viewport.
    function fit() {
      if (!container || !player) return;
      const width = container.clientWidth, height = container.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(1, width / 320, height / 300);
      player.style.width = Math.round(width / scale) + "px";
      player.style.height = Math.round(height / scale) + "px";
      player.style.transform = scale === 1 ? "" : "scale(" + scale + ")";
    }
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(container);
    return () => watch.disconnect();
  }, []);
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
        <button type="button" onClick={() => { if (frame.current) frame.current.src = source + "&mode=explore"; }} className="min-h-9 shrink-0 rounded border border-cyan-200/30 px-2 text-xs text-cyan-50 hover:bg-cyan-300/20 focus-visible:outline focus-visible:outline-2">Man Cave ↗</button>
      </div>
      <div ref={viewport} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <iframe ref={frame} title="Dotan’s personal site inside the Man Cave" src={source} className="absolute left-0 top-0 block h-full w-full origin-top-left border-0 bg-[#101419]" />
      </div>
    </section>
  );
}
