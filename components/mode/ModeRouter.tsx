"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { motion, useReducedMotion } from "framer-motion";
import { useApp } from "@/lib/store";
import { LoadingScreen } from "@/components/room/LoadingScreen";
import { MiniDotan } from "@/components/clean/MiniDotan";
import { Cursor } from "@/components/ui/Cursor";

const RoomScene = dynamic(
  () => import("@/components/room/RoomScene"),
  {
    ssr: false,
    loading: () => <LoadingScreen />,
  },
);

// Explore has no permanent companion. Keep the same consent UI until a choice is made.
function ExploreConsent() {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const sync = () => setPending(!!window.dvConsent?.prompting);
    sync();
    document.addEventListener("dv-consent-open", sync);
    document.addEventListener("dv-consent-close", sync);
    return () => {
      document.removeEventListener("dv-consent-open", sync);
      document.removeEventListener("dv-consent-close", sync);
    };
  }, []);
  if (!pending) return null;
  // Keep keyboard input in the prompt from navigating the room.
  return (
    <div onKeyDown={(event) => event.stopPropagation()}>
      <MiniDotan />
    </div>
  );
}

export function ModeRouter({ cleanContent }: { cleanContent: ReactNode }) {
  const inception = usePathname() === "/inception";
  const mode = useApp((s) => s.mode);
  const setMode = useApp((s) => s.setMode);
  const [hydrated, setHydrated] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const url = new URL(window.location.href);
    const param = url.searchParams.get("mode");
    if (param === "explore") setMode("explore");
    else setMode("clean");
    setHydrated(true);
  }, [setMode]);

  useEffect(() => {
    function onPop() {
      const url = new URL(window.location.href);
      const param = url.searchParams.get("mode");
      setMode(param === "explore" ? "explore" : "clean");
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [setMode]);

  useEffect(() => {
    if (!inception || window.parent === window) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      window.setTimeout(() => {
        if (!event.defaultPrevented) window.parent.postMessage("man-cave-inception:close", window.location.origin);
      }, 0);
    };
    // Room-level handlers get first refusal, so Escape can close a game or return to the inner overview.
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [inception]);

  // Enter fades only: an exit animation under AnimatePresence "wait" never completed
  // (nested presence in the clean tree), which stranded in-page mode switches.
  return mode === "clean" ? (
    <>
      {hydrated && <Cursor />}
      {hydrated && <MiniDotan />}
      <motion.div
        key="clean"
        // Keep the server-rendered tree mounted and visible through hydration.
        initial={hydrated && !reducedMotion ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        {cleanContent}
      </motion.div>
    </>
  ) : (
    <motion.div
      key="explore"
      initial={reducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <RoomScene inception={inception} />
      {!inception && <ExploreConsent />}
    </motion.div>
  );
}
