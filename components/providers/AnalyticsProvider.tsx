"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { initAnalytics } from "@/lib/analytics";

function hasConsent() {
  return window.dvConsent?.get() === "granted";
}

function subscribeToConsent(sync: () => void) {
  // A deferred consent.js can restore a saved choice after hydration starts.
  document.addEventListener("DOMContentLoaded", sync);
  document.addEventListener("dv-consent-close", sync);
  return () => {
    document.removeEventListener("DOMContentLoaded", sync);
    document.removeEventListener("dv-consent-close", sync);
  };
}

function redactUrl<T extends { url: string }>(event: T): T | null {
  // Injected scripts can outlive their React components after revocation.
  if (!hasConsent()) return null;
  const url = new URL(event.url);
  return { ...event, url: url.origin + url.pathname };
}

// The server cannot know whether this document was opened in a frame.
// Keep hydration markup identical, then enable providers only at top level.
const subscribeToFrame = () => () => {};
const serverFalse = () => false;
const browserIsTopLevel = () => window.top === window;

export function AnalyticsProvider() {
  const inception = usePathname() === "/inception";
  const topLevel = useSyncExternalStore(subscribeToFrame, browserIsTopLevel, serverFalse);
  const granted = useSyncExternalStore(subscribeToConsent, hasConsent, serverFalse);
  const enabled = !inception && topLevel;
  // Queues consent-default + config only. public/consent.js loads gtag.js and ProveSource after Accept.
  useEffect(() => {
    if (enabled) initAnalytics();
  }, [enabled]);
  if (!enabled || !granted) return null;
  return (
    <>
      <Analytics beforeSend={redactUrl} />
      <SpeedInsights beforeSend={redactUrl} />
    </>
  );
}
