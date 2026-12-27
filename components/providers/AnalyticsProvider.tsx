"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { initAnalytics } from "@/lib/analytics";

function redactUrl<T extends { url: string }>(event: T): T {
  const url = new URL(event.url);
  return { ...event, url: url.origin + url.pathname };
}

export function AnalyticsProvider() {
  const inception = usePathname() === "/inception";
  const enabled = !inception && (typeof window === "undefined" || window.top === window);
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
