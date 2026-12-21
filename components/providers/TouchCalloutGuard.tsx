"use client";

import { useEffect } from "react";

const surfaces = "button, [role='button'], [role='option'], [role='tab'], .room-rail, [data-room] canvas, [data-embed-player] a";
const editable = "input, textarea, select, [contenteditable]:not([contenteditable='false']), [data-allow-touch-callout]";

export function TouchCalloutGuard() {
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest(editable) || !target.closest(surfaces)) return;
      // Touch-originated contextmenu is a PointerEvent on Chromium and may be
      // a legacy MouseEvent on iOS WebKit. Leave desktop right-click intact.
      const pointer = "pointerType" in event ? event.pointerType : "";
      const touch = pointer === "touch" || (!pointer && matchMedia("(hover: none) and (pointer: coarse)").matches);
      if (touch) event.preventDefault();
    };
    document.addEventListener("contextmenu", onContextMenu, true);
    return () => document.removeEventListener("contextmenu", onContextMenu, true);
  }, []);
  return null;
}
