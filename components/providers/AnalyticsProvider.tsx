"use client";

import { useEffect } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { initAnalytics } from "@/lib/analytics";

function redactUrl<T extends { url: string }>(event: T): T {
  const url = new URL(event.url);
  return { ...event, url: url.origin + url.pathname };
}

export function AnalyticsProvider() {
  // Queues consent-default + config only. public/consent.js loads gtag.js and ProveSource after Accept.
  useEffect(() => {
    initAnalytics();
  }, []);
  return (
    <>
      <Analytics beforeSend={redactUrl} />
      <SpeedInsights beforeSend={redactUrl} />
    </>
  );
}
