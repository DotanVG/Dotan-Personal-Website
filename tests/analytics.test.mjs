import { test } from "node:test";
import assert from "node:assert/strict";
import { initAnalytics, trackEvent } from "../lib/analytics.ts";
import { site } from "../content/site.ts";
import { readFileSync } from "node:fs";

test("analytics is safe during server rendering", () => {
  assert.equal(typeof window, "undefined");
  assert.doesNotThrow(() => { initAnalytics(); trackEvent("server"); });
});

test("an early event queues config first, preserves the dataLayer and initializes once", () => {
  const existing = { existing: true };
  const queue = [existing];
  globalThis.window = { dataLayer: queue };
  try {
    trackEvent("mode_toggle", { to: "explore" });
    const gtag = window.gtag;
    initAnalytics();
    trackEvent("contact_form_submit_success");
    assert.equal(window.gtag, gtag);
    assert.equal(window.dataLayer, queue);
    assert.equal(queue[0], existing);
    assert.deepEqual(Array.from(queue[1]), ["consent", "default", {
      analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
    }], "Consent Mode v2 default is queued before js/config");
    assert.deepEqual(Array.from(queue[2]).slice(0, 1), ["js"]);
    assert.ok(Array.from(queue[2])[1] instanceof Date);
    assert.deepEqual(Array.from(queue[3]), ["config", site.services.gaId, { allow_google_signals: false, allow_ad_personalization_signals: false }]);
    assert.deepEqual(Array.from(queue[4]), ["event", "mode_toggle", { to: "explore" }]);
    assert.deepEqual(Array.from(queue[5]), ["event", "contact_form_submit_success", {}]);
    assert.equal(queue.length, 6, "one consent default, one config/pageview, both events kept");
    assert.equal(Object.prototype.toString.call(queue[4]), "[object Arguments]");
  } finally {
    delete globalThis.window;
  }
});

test("events still use an existing gtag function after the loader takes over", () => {
  const calls = [];
  const gtag = (...args) => calls.push(args);
  globalThis.window = { gtag };
  try {
    initAnalytics();
    trackEvent("marker_open", { slug: "zota" });
    assert.equal(window.gtag, gtag);
    assert.deepEqual(calls, [["event", "marker_open", { slug: "zota" }]]);
  } finally {
    delete globalThis.window;
  }
});

test("the consent default is not queued twice when consent.js already queued it", () => {
  const queue = [];
  globalThis.window = { dataLayer: queue, __dvConsentDefault: true };
  try {
    initAnalytics();
    assert.deepEqual(queue.map((command) => Array.from(command)[0]), ["js", "config"]);
  } finally {
    delete globalThis.window;
  }
});

test("the layout loads the shared consent snippet and no longer loads gtag.js itself", () => {
  const layout = readFileSync("app/layout.tsx", "utf8");
  assert.match(layout, /src="\/consent\.js"/);
  assert.match(layout, /data-ga-hosts="dotanv.vercel.app"/);
  assert.match(layout, /dotanv-git-staging-dotanvgs-projects\.vercel\.app/);
  assert.match(layout, /dotanv-\*-dotanvgs-projects\.vercel\.app/);
  assert.doesNotMatch(layout, /data-ga-hosts="[^"]*(staging|dotanvgs)/);
  assert.match(layout, /data-manage-config="false"/);
  assert.match(layout, /data-privacy-url="\/privacy"/);
  assert.doesNotMatch(readFileSync("components/providers/AnalyticsProvider.tsx", "utf8"), /googletagmanager/);
  assert.match(readFileSync("components/clean/Footer.tsx", "utf8"), /PrivacySettingsButton/);
  assert.match(readFileSync("components/clean/PrivacySettingsButton.tsx", "utf8"), /data-dv-consent-open/);
  assert.match(readFileSync("components/clean/Footer.tsx", "utf8"), /href="\/privacy"/);
});
