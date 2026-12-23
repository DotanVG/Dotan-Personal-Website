import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors } from "./lib.mjs";

const DEFAULT_DENIED = {
  analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
};

async function setup() {
  const ctx = await launch({ width: 390, mobile: true, reducedMotion: "reduce", consent: "prompt" });
  const { page } = ctx;
  await page.route("**/_vercel/**", (route) => route.fulfill({ contentType: "application/javascript", body: "" }));
  await page.route("https://formspree.io/**", (route) => route.fulfill({
    contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"ok":true}',
  }));
  await page.addInitScript(() => {
    window.idleTasks = [];
    window.requestIdleCallback = (callback) => window.idleTasks.push(callback);
    window.cancelIdleCallback = (id) => { window.idleTasks[id - 1] = null; };
  });
  ctx.requests = 0;
  ctx.proveRequests = 0;
  await page.route("https://cdn.provesrc.com/**", async (route) => {
    ctx.proveRequests++;
    await route.fulfill({ contentType: "application/javascript", body: "" });
  });
  let release;
  const downloaded = new Promise((resolve) => { release = resolve; });
  ctx.release = release;
  await page.route("https://www.googletagmanager.com/gtag/js**", async (route) => {
    ctx.requests++;
    await downloaded;
    // Exercise the Google command-queue contract without sending test telemetry.
    await route.fulfill({ contentType: "application/javascript", body: `
      window.receivedAnalytics = window.dataLayer.map(command => Array.from(command));
      const push = window.dataLayer.push.bind(window.dataLayer);
      window.dataLayer.push = function(command) {
        window.receivedAnalytics.push(Array.from(command));
        return push(command);
      };
      window.analyticsLoaded = true;
    ` });
  });
  ctx.runIdle = () => page.evaluate(() => {
    for (const task of window.idleTasks.splice(0)) task?.({ didTimeout: false, timeRemaining: () => 50 });
  });
  ctx.submit = async () => {
    const contact = page.locator("#contact");
    await contact.getByLabel("Name", { exact: true }).fill("Local test");
    await contact.getByLabel("Email", { exact: true }).fill("test@example.com");
    await contact.getByLabel("Message", { exact: true }).fill("Local test; request intercepted.");
    await contact.locator('button[type="submit"]').click();
    await contact.getByRole("status").filter({ hasText: "Message sent." }).waitFor();
  };
  return ctx;
}

test("gtag.js stays off on this host; Accept still queues consent update and contact events", async () => {
  const ctx = await setup();
  const { browser, page, logs, release, runIdle, submit } = ctx;
  try {
    await page.goto(BASE);
    await page.waitForFunction(() => typeof window.gtag === "function" && window.dvConsent && (window.idleTasks.length > 0 || document.querySelector("[data-dv-consent]")));
    await runIdle();
    const bar = page.locator("[data-dv-consent]");
    await bar.waitFor();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    assert.equal(ctx.requests, 0, "no Google loader request before consent, even after load + idle");
    assert.equal(ctx.proveRequests, 0, "no ProveSource request before Accept");
    assert.doesNotMatch(await page.evaluate(() => document.cookie), /_ga/);
    const early = await page.evaluate(() => window.dataLayer.map((command) => Array.from(command)));
    assert.deepEqual(early[0], ["consent", "default", DEFAULT_DENIED], "consent default is the first command");
    assert.equal(early.filter(([command, type]) => command === "consent" && type === "default").length, 1);
    const [accept, decline] = [bar.locator('[data-dvc="accept"]'), bar.locator('[data-dvc="reject"]')];
    const [a, d] = [await accept.boundingBox(), await decline.boundingBox()];
    assert.ok(Math.abs(a.width - d.width) < 24 && a.height === d.height, "Accept and No thanks have equal prominence");
    assert.equal(await bar.getByRole("link", { name: "Privacy" }).getAttribute("href"), "/privacy");
    assert.equal(await bar.getAttribute("aria-modal"), null);

    await accept.click();
    await bar.waitFor({ state: "detached" });
    await page.waitForFunction(() => document.querySelector('script[src*="cdn.provesrc.com/provesrc.js"]'));
    assert.equal(ctx.proveRequests, 1, "Accept requests provesrc.js");
    await submit();
    await runIdle();
    // data-ga-hosts is the production hostname, so the local server must not fetch gtag.js.
    assert.equal(ctx.requests, 0, "gtag.js is not requested off the production host");
    assert.equal(await page.locator('script[src*="googletagmanager.com/gtag/js"]').count(), 0);
    const queued = await page.evaluate(() => window.dataLayer.map((command) => Array.from(command)));
    assert.deepEqual(queued.map(([command, name]) => [command, command === "js" ? "timestamp" : name]), [
      ["consent", "default"], ["js", "timestamp"], ["config", "G-EFHW18YHGH"],
      ["consent", "update"],
      ["event", "contact_form_submit_success"],
    ]);
    assert.deepEqual(queued[2][2], { allow_google_signals: false, allow_ad_personalization_signals: false });
    assert.deepEqual(queued[3][2], { analytics_storage: "granted" });
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("dv-consent"))).analytics, "granted");
    assert.deepEqual(realErrors(logs), []);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('script[src*="cdn.provesrc.com/provesrc.js"]'));
    assert.equal(ctx.proveRequests, 2, "a stored accept requests provesrc.js again");
  } finally {
    release();
    await browser.close();
  }
});

test("Decline keeps Google Analytics off across reloads and the footer reopens settings", async () => {
  const ctx = await setup();
  const { browser, page, logs, release, runIdle } = ctx;
  try {
    await page.goto(BASE);
    await page.waitForFunction(() => window.idleTasks.length > 0 || document.querySelector("[data-dv-consent]"));
    await runIdle();
    await page.locator("[data-dv-consent]").waitFor();
    assert.equal(ctx.proveRequests, 0, "no ProveSource request on a fresh visit");
    await page.locator('[data-dv-consent] [data-dvc="reject"]').click();
    await runIdle();
    assert.equal(ctx.proveRequests, 0, "Reject does not request ProveSource");
    await page.reload();
    await page.waitForFunction(() => window.dvConsent && (window.idleTasks.length > 0 || document.querySelector("[data-mini-dotan]")));
    await runIdle();
    assert.equal(await page.locator("[data-dv-consent]").count(), 0, "a stored choice hides the prompt");
    assert.equal(ctx.requests, 0);
    assert.equal(ctx.proveRequests, 0, "Reject stays off across reload");
    assert.equal(await page.locator('script[src*="cdn.provesrc.com/provesrc.js"]').count(), 0);
    const footer = page.locator("footer");
    assert.ok(await footer.getByText("Google Analytics runs only if you opt in.", { exact: false }).first().isVisible());
    assert.equal(await footer.getByRole("link", { name: "Privacy", exact: true }).getAttribute("href"), "/privacy");
    await footer.getByRole("button", { name: "Privacy settings" }).click();
    await page.locator("[data-dv-consent]").waitFor();
    assert.match(await page.locator("[data-dv-consent]").innerText(), /Google Analytics cookies/);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    release();
    await browser.close();
  }
});
