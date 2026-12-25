"use client";

import { useLayoutEffect, useRef } from "react";
import { BOARD_ART_HEIGHT, BOARD_ART_WIDTH, BOARD_ENTRIES } from "./whiteboardContent";

const INK = "#45688d";

function oval({ x, y, w, h }: (typeof BOARD_ENTRIES)[number]["hit"]) {
  // Slightly asymmetric pressure and a short overlap keep this from looking like an SVG ellipse.
  const X = (f: number) => x + w * f;
  const Y = (f: number) => y + h * f;
  return `M ${X(.68)} ${Y(.03)}
    C ${X(.5)} ${Y(-.13)} ${X(.17)} ${Y(-.16)} ${X(.055)} ${Y(.16)}
    C ${X(-.1)} ${Y(.46)} ${X(-.04)} ${Y(.87)} ${X(.13)} ${Y(.99)}
    C ${X(.29)} ${Y(1.13)} ${X(.79)} ${Y(1.15)} ${X(.94)} ${Y(.87)}
    C ${X(1.08)} ${Y(.64)} ${X(1.05)} ${Y(.29)} ${X(.92)} ${Y(.15)}
    Q ${X(.82)} ${Y(.022)} ${X(.65)} ${Y(.012)}`;
}

/** A projected affordance, never part of stored or rendered whiteboard ink. */
export function WhiteboardCareerCue({ item, enabled }: { item: string | null; enabled: boolean }) {
  const ref = useRef<SVGPathElement>(null);

  useLayoutEffect(() => {
    const path = ref.current;
    if (!path) return;
    const entry = enabled ? BOARD_ENTRIES.find(({ key }) => key === item) : undefined;
    const current = path.dataset.entry;
    const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    let animation: Animation | undefined;

    function show() {
      if (!path) return;
      if (!entry) {
        path.removeAttribute("d");
        delete path.dataset.entry;
        return;
      }
      path.setAttribute("d", oval(entry.hit));
      path.dataset.entry = entry.key;
      path.style.strokeDashoffset = "0";
      if (motion && current !== entry.key) {
        animation = path.animate([{ strokeDashoffset: "1" }, { strokeDashoffset: "0" }], { duration: 370, easing: "ease-out" });
      }
    }

    if (!enabled || !motion || !current || current === entry?.key) {
      show();
    } else {
      animation = path.animate(
        [{ strokeDashoffset: getComputedStyle(path).strokeDashoffset }, { strokeDashoffset: "1" }],
        { duration: 135, easing: "ease-in", fill: "forwards" },
      );
      animation.onfinish = () => {
        animation?.cancel();
        show();
      };
    }

    return () => {
      // Keep a partially completed stroke in place if the target changes quickly.
      if (animation) {
        path.style.strokeDashoffset = getComputedStyle(path).strokeDashoffset;
        animation.onfinish = null;
        animation.cancel();
      }
    };
  }, [item, enabled]);

  return (
    <svg aria-hidden="true" data-board-career-cue viewBox={`0 0 ${BOARD_ART_WIDTH} ${BOARD_ART_HEIGHT}`} preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden">
      <path ref={ref} pathLength={1} fill="none" stroke={INK} strokeOpacity=".83" strokeLinecap="round"
        strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeDasharray="1 1"
        className="drop-shadow-[0_0_1px_#45688d55]" />
    </svg>
  );
}
