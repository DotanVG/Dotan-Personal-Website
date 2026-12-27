import { site } from "@/content/site";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
    __dvConsentDefault?: boolean;
  }
}

export function initAnalytics(): void {
  if (typeof window === "undefined") return;
  if ((window.top && window.top !== window) || window.location?.pathname === "/inception" || typeof window.gtag === "function") return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    // Preserve the existing gtag arguments-object queue format.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  // Consent Mode v2: everything denied until the visitor accepts. public/consent.js
  // queues the default first and is the only code that loads gtag.js.
  if (!window.__dvConsentDefault) {
    window.__dvConsentDefault = true;
    window.gtag("consent", "default", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  }
  window.gtag("js", new Date());
  window.gtag("config", site.services.gaId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
}

export function trackEvent(name: string, params: Record<string, unknown> = {}): void {
  if (typeof window === "undefined") return;
  initAnalytics();
  window.gtag?.("event", name, params);
}
