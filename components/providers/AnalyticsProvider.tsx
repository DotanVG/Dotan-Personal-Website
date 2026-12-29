"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { initAnalytics } from "@/lib/analytics";

function redactUrl<T extends { url: string }>(event: T): T {
  const url = new URL(event.url);
  return { ...event, url: url.origin + url.pathname };
}

// The server cannot know whether this document was opened in a frame.
// Keep hydration markup identical, then enable providers only at top level.
const subscribeToFrame = () => () => {};
const serverIsTopLevel = () => false;
const browserIsTopLevel = () => window.top === window;

export function AnalyticsProvider() {
  const inception = usePathname() === "/inception";
  const topLevel = useSyncExternalStore(subscribeToFrame, browserIsTopLevel, serverIsTopLevel);
  const enabled = !inception && topLevel;
  // Queues consent-default + config only. public/consent.js loads gtag.js and ProveSource after Accept.
  useEffect(() => {
    if (enabled) initAnalytics();
  }, [enabled]);
  if (!enabled) return null;
  return (
    <>
      <Analytics beforeSend={redactUrl} />
      <SpeedInsights beforeSend={redactUrl} />
    </>
  );
}
