"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

export default function InceptionBrowser({ onClose }: { onClose: () => void }) {
  // Distinguish each explicitly opened document: browsers stop repeated
  // same-URL iframe ancestry after multiple identical levels.
  const layer = Number(typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("layer"));
  const nextLayer = Number.isSafeInteger(layer) && layer >= 1 ? layer + 1 : 1;
  const source = "/inception?mode=explore&layer=" + nextLayer;
  const frame = useRef<HTMLIFrameElement>(null);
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
      <div ref={viewport} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <iframe ref={frame} title="Dotan’s personal site inside the Man Cave" src={source} className="absolute left-0 top-0 block h-full w-full origin-top-left border-0 bg-[#101419]" />
      </div>
    </section>
  );
}
