"use client";

import { useEffect } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { initAnalytics } from "@/lib/analytics";
import { bindProveSource } from "@/lib/proveSource";

function redactUrl<T extends { url: string }>(event: T): T {
  const url = new URL(event.url);
  return { ...event, url: url.origin + url.pathname };
}

export function AnalyticsProvider() {
  // Queues consent-default + config only; gtag.js and ProveSource load after Accept.
  useEffect(() => {
    initAnalytics();
    bindProveSource();
  }, []);
  return (
    <>
      <Analytics beforeSend={redactUrl} />
      <SpeedInsights beforeSend={redactUrl} />
    </>
  );
}
