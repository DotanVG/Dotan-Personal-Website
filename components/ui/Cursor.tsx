"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { useIsMobile } from "@/lib/useIsMobile";

export function Cursor() {
  const isMobile = useIsMobile();
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 600, damping: 40, mass: 0.3 });
  const sy = useSpring(y, { stiffness: 600, damping: 40, mass: 0.3 });
  const [active, setActive] = useState(false);
  const hover = useRef(false);

  useEffect(() => {
    if (isMobile) return;
    const root = document.documentElement;
    const fine = window.matchMedia("(min-width: 768px) and (hover: hover) and (pointer: fine) and (forced-colors: none)");
    function move(e: PointerEvent) {
      if (!fine.matches || e.pointerType !== "mouse") return;
      if (!root.hasAttribute("data-clean-cursor")) {
        // Seed at the actual mouse position on re-entry rather than flying in from offscreen.
        sx.jump(e.clientX);
        sy.jump(e.clientY);
        root.setAttribute("data-clean-cursor", "");
      }
      x.set(e.clientX);
      y.set(e.clientY);
      const t = e.target instanceof Element ? e.target : null;
      const interactive = !!t?.closest("a, button, [role='button'], [data-cursor='hover']");
      if (hover.current !== interactive) {
        hover.current = interactive;
        setActive(interactive);
      }
    }
    const leave = () => root.removeAttribute("data-clean-cursor");
    const pointerOut = (e: PointerEvent) => { if (!e.relatedTarget) leave(); };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerout", pointerOut);
    window.addEventListener("blur", leave);
    fine.addEventListener("change", leave);
    return () => {
      leave();
      fine.removeEventListener("change", leave);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerout", pointerOut);
      window.removeEventListener("blur", leave);
    };
  }, [isMobile, sx, sy, x, y]);

  if (isMobile) return null;

  return (
    <motion.div
      data-site-cursor
      aria-hidden
      style={{ x: sx, y: sy }}
      className="pointer-events-none fixed left-0 top-0 z-[100] hidden md:block"
    >
      {/* Outer ring — expands on hover */}
      <motion.div
        animate={{
          scale: active ? 1 : 0,
          opacity: active ? 0.5 : 0,
        }}
        transition={{ type: "spring", stiffness: 350, damping: 26 }}
        className="-translate-x-1/2 -translate-y-1/2 absolute rounded-full border border-ink mix-blend-difference"
        style={{ width: 36, height: 36 }}
      />
      {/* Core dot — shrinks on hover */}
      <motion.div
        animate={{
          scale: active ? 0.5 : 1,
          opacity: active ? 0.5 : 0.85,
        }}
        transition={{ type: "spring", stiffness: 400, damping: 28 }}
        className="-translate-x-1/2 -translate-y-1/2 rounded-full bg-ink mix-blend-difference"
        style={{ width: 16, height: 16 }}
      />
    </motion.div>
  );
}
