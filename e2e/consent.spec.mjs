// Consent v2 against a local production build. GA requests are intercepted and never leave the machine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { BASE, realErrors } from "./lib.mjs";

const GA = /google-analytics\.com|googletagmanager\.com|g\.doubleclick\.net/;
const PROVE = /cdn\.provesrc\.com/;
const VIEWPORTS = [
  [360, 800], [375, 667], [390, 844], [667, 375], [844, 390],
  [768, 1024], [1366, 600], [1366, 768], [1440, 900], [1920, 1080],
];
const SHOTS = [[375, 667], [844, 390], [1440, 900]];

function artDir() {
  const preferred = "/opt/cursor/artifacts/dot-172";
  try {
    mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch {
    const fallback = path.resolve("e2e/artifacts/dot-172");
    mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

const ART = artDir();

function overlapArea(a, b) {
  if (!a || !b) return 0;
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return width * height;
}

async function launch({ width = 1440, height = 900, prodHost = false, lang = "en", theme = "light" } = {}) {
  const browser = await chromium.launch({
    channel: process.env.E2E_CHANNEL ?? "chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
  });
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: theme,
    reducedMotion: "no-preference",
    locale: lang === "he" ? "he-IL" : "en-US",
  });
  await context.addInitScript(({ prodHost, lang, theme }) => {
    try { localStorage.setItem("theme", theme); } catch { /* ignore */ }
    const config = {};
    if (prodHost) config.hosts = [location.hostname];
    if (lang === "he") config.lang = "he";
    if (Object.keys(config).length) window.dvConsentConfig = config;
  }, { prodHost, lang, theme });
  const page = await context.newPage();
  const hits = [];
  page.on("request", (req) => {
    const url = req.url();
    if (GA.test(url) || PROVE.test(url)) hits.push(url);
  });
  await page.route(GA, (route) => route.fulfill({
    status: 200, contentType: "application/javascript", body: "/* intercepted */",
  }));
  await page.route(PROVE, (route) => route.fulfill({
    status: 200, contentType: "application/javascript", body: "",
  }));
  await page.route(/\/_vercel\//, (route) => route.fulfill({ status: 204, body: "" }));
  await page.route(/formspree/i, (route) => route.fulfill({
    status: 200, contentType: "application/json", body: "{\"ok\":true}",
  }));
  const logs = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") logs.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
  return { browser, context, page, hits, logs };
}

function gaHits(hits) {
  return hits.filter((url) => GA.test(url));
}

async function lineCount(page) {
  return page.evaluate(() => {
    const node = document.querySelector("[data-dv-consent-text]");
    const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
    return node.getBoundingClientRect().height / lineHeight;
  });
}

test("fresh profile: Reject sends no GA or ads requests across about 60s of navigation", { timeout: 120000 }, async () => {
  const ctx = await launch({ width: 390, height: 844 });
  const { browser, context, page, hits, logs } = ctx;
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    const skin = page.locator("[data-dv-consent-skin]");
    await skin.waitFor();
    await page.screenshot({ path: path.join(ART, "reject-01-prompt.png") });
    assert.equal(gaHits(hits).length, 0);
    assert.equal(hits.filter((url) => PROVE.test(url)).length, 0);
    await page.locator('[data-dvc="reject"]').click();
    await skin.waitFor({ state: "detached" });
    await page.screenshot({ path: path.join(ART, "reject-02-dismissed.png") });
    const paths = ["/", "/privacy", "/#projects", "/#contact"];
    const deadline = Date.now() + 60000;
    let visits = 0;
    while (Date.now() < deadline) {
      await page.goto(BASE + paths[visits % paths.length], { waitUntil: "domcontentloaded" });
      visits += 1;
      await page.waitForTimeout(4000);
    }
    await page.screenshot({ path: path.join(ART, "reject-03-later.png") });
    assert.ok(visits >= 4, "navigated several pages");
    assert.equal(gaHits(hits).length, 0, `GA/ads hits: ${gaHits(hits).join(" ")}`);
    assert.equal(hits.filter((url) => PROVE.test(url)).length, 0);
    assert.equal(await page.locator('script[src*="googletagmanager"], script[src*="google-analytics"], script[src*="doubleclick"], script[src*="provesrc"]').count(), 0);
    const cookies = await context.cookies();
    assert.equal(cookies.filter((cookie) => cookie.name.startsWith("_ga")).length, 0);
    assert.equal(await page.locator("[data-dv-consent-skin]").count(), 0, "no re-prompt after navigation");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    assert.equal(await page.locator("[data-dv-consent-skin]").count(), 0, "no re-prompt on refresh");
    assert.deepEqual(realErrors(logs), []);
    writeFileSync(path.join(ART, "reject-counts.json"), JSON.stringify({ visits, ga: gaHits(hits).length, prove: hits.length }, null, 2));
  } finally {
    await browser.close();
  }
});

test("Accept on a prod-host override requests GA exactly once, and the request is intercepted", { timeout: 60000 }, async () => {
  const { browser, page, hits, logs } = await launch({ prodHost: true, width: 1280, height: 800 });
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.locator("[data-dv-consent-skin]").waitFor();
    await page.locator('[data-dvc="accept"]').click();
    await page.waitForFunction(() => document.querySelectorAll('script[src*="googletagmanager.com/gtag/js"]').length === 1);
    assert.equal(gaHits(hits).length, 1, "one GA loader hit proves the reject test is not vacuous");
    assert.equal(hits.filter((url) => PROVE.test(url)).length, 1);
    assert.match(gaHits(hits)[0], /googletagmanager\.com\/gtag\/js/);
    const queued = await page.evaluate(() => window.dataLayer.map((command) => Array.from(command)));
    const update = queued.findIndex(([command, name]) => command === "consent" && name === "update");
    assert.ok(update > 0);
    assert.deepEqual(queued[update][2], { analytics_storage: "granted" });
    assert.deepEqual(realErrors(logs), []);
    writeFileSync(path.join(ART, "accept-counts.json"), JSON.stringify({ ga: gaHits(hits), prove: hits.filter((url) => PROVE.test(url)) }, null, 2));
  } finally {
    await browser.close();
  }
});

test("an iframe embed shows no prompt and loads no GA", { timeout: 60000 }, async () => {
  const { browser, page, hits, logs } = await launch({ width: 1024, height: 768 });
  try {
    // Production sends X-Frame-Options: DENY. The parent is same-origin and this
    // fixture rewrites that header to frame-ancestors 'self' so the embedded guard
    // can run. The live header is unchanged.
    await page.route(BASE + "/iframe-fixture", (route) => route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>embed</title><iframe src=\"/\" style=\"width:960px;height:640px;border:0\"></iframe>",
    }));
    await page.route(BASE + "/", async (route) => {
      const res = await fetch(BASE + "/", { headers: { accept: "text/html" } });
      const headers = {};
      res.headers.forEach((value, key) => { headers[key] = value; });
      delete headers["x-frame-options"];
      delete headers["content-encoding"];
      delete headers["content-length"];
      if (headers["content-security-policy"]) {
        headers["content-security-policy"] = headers["content-security-policy"].replace(/frame-ancestors[^;]*/i, "frame-ancestors 'self'");
      }
      await route.fulfill({
        status: res.status,
        headers,
        contentType: "text/html; charset=utf-8",
        body: await res.text(),
      });
    });
    await page.route(/\/_vercel\//, (route) => route.fulfill({
      status: 200, contentType: "application/javascript", body: "",
    }));
    await page.goto(BASE + "/iframe-fixture", { waitUntil: "domcontentloaded" });
    const iframe = page.locator("iframe");
    await iframe.waitFor();
    let frame = null;
    for (let i = 0; i < 50 && !frame; i += 1) {
      frame = await (await iframe.elementHandle()).contentFrame();
      if (!frame) await page.waitForTimeout(100);
    }
    assert.ok(frame, "iframe loaded the site");
    await frame.waitForSelector("h1");
    await frame.waitForFunction(() => window.dvConsent);
    assert.equal(await frame.evaluate(() => window.dvConsent.prompting), false);
    assert.equal(await frame.locator("[data-dv-consent-skin]").count(), 0);
    assert.match(await frame.locator("h1").innerText(), /Dotan/);
    await page.waitForTimeout(1000);
    assert.equal(gaHits(hits).length, 0);
    assert.equal(hits.filter((url) => PROVE.test(url)).length, 0);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("Mini Dotan covers none of the hero CTAs", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1440, height: 900 });
  const rows = [];
  try {
    for (const [width, height] of VIEWPORTS) {
      await page.setViewportSize({ width, height });
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      const skin = page.locator("[data-dv-consent-skin]");
      await skin.waitFor();
      await page.locator("[data-mini-dotan]").waitFor();
      await page.waitForTimeout(250);
      const skinBox = await skin.boundingBox();
      assert.ok(skinBox, `${width}x${height} skin has a box`);
      const ctas = page.locator("#top a");
      const touch = page.getByRole("link", { name: /Let.s get in touch/ });
      const boxes = [];
      for (const box of await ctas.evaluateAll((nodes) => nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, text: node.textContent };
      }))) boxes.push(box);
      const touchBox = await touch.boundingBox();
      if (touchBox) boxes.push({ ...touchBox, text: "Let's get in touch" });
      let covered = 0;
      for (const box of boxes) covered += overlapArea(skinBox, box);
      const lines = await lineCount(page);
      const pet = await page.locator("[data-mini-dotan]").boundingBox();
      const petCovered = overlapArea(skinBox, pet);
      let headerCovered = 0;
      if (width > height && height <= 420) {
        const brand = await page.locator("header a").first().boundingBox();
        const eyebrow = await page.locator("#top p").first().boundingBox();
        headerCovered = overlapArea(brand, eyebrow);
      }
      rows.push({
        viewport: `${width}x${height}`,
        covered,
        petCovered,
        headerCovered,
        lines: Number(lines.toFixed(2)),
        skin: skinBox,
      });
      assert.equal(covered, 0, `${width}x${height} covers ${covered}px of hero CTAs`);
      assert.equal(petCovered, 0, `${width}x${height} covers ${petCovered}px of the Mini Dotan pet`);
      assert.equal(headerCovered, 0, `${width}x${height} eyebrow covers ${headerCovered}px of the header brand`);
      assert.ok(lines <= 2.2, `${width}x${height} copy is ${lines} lines`);
    }
    writeFileSync(path.join(ART, "overlap.json"), JSON.stringify(rows, null, 2));
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("Escape rejects, and Tab plus Enter can reject, with no GA", { timeout: 60000 }, async () => {
  const esc = await launch({ width: 1280, height: 800 });
  try {
    await esc.page.goto(BASE, { waitUntil: "domcontentloaded" });
    await esc.page.locator("[data-dv-consent-skin]").waitFor();
    await esc.page.keyboard.press("Escape");
    await esc.page.waitForFunction(() => window.dvConsent.get() === "denied");
    assert.equal(await esc.page.locator("[data-dv-consent-skin]").count(), 0);
    assert.equal(gaHits(esc.hits).length, 0);
    assert.deepEqual(realErrors(esc.logs), []);
  } finally {
    await esc.browser.close();
  }

  const keys = await launch({ width: 1280, height: 800 });
  try {
    await keys.page.goto(BASE, { waitUntil: "domcontentloaded" });
    await keys.page.locator("[data-dv-consent-skin]").waitFor();
    const clickable = await keys.page.evaluate(() => {
      const link = document.querySelector("#top a");
      return !!link && getComputedStyle(link).pointerEvents !== "none";
    });
    assert.equal(clickable, true, "the prompt does not block the page");
    let focused = "";
    let tabs = 0;
    for (; tabs < 12 && focused !== "reject"; tabs += 1) {
      await keys.page.keyboard.press("Tab");
      focused = await keys.page.evaluate(() => document.activeElement?.getAttribute("data-dvc") || "");
    }
    assert.equal(focused, "reject", "No thanks is reachable by Tab");
    assert.ok(tabs <= 8, `prompt took ${tabs} Tabs`);
    await keys.page.keyboard.press("Enter");
    await keys.page.waitForFunction(() => window.dvConsent.get() === "denied");
    assert.equal(await keys.page.locator("[data-dv-consent-skin]").count(), 0);
    assert.equal(gaHits(keys.hits).length, 0);
    assert.deepEqual(realErrors(keys.logs), []);
  } finally {
    await keys.browser.close();
  }
});

test("screenshots: light and dark, Hebrew and English, three viewports", { timeout: 180000 }, async () => {
  const browser = await chromium.launch({
    channel: process.env.E2E_CHANNEL ?? "chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
  });
  try {
    for (const theme of ["light", "dark"]) {
      for (const lang of ["en", "he"]) {
        for (const [width, height] of SHOTS) {
          const context = await browser.newContext({
            viewport: { width, height },
            colorScheme: theme,
            locale: lang === "he" ? "he-IL" : "en-US",
          });
          await context.addInitScript(({ lang, theme }) => {
            try { localStorage.setItem("theme", theme); } catch { /* ignore */ }
            if (lang === "he") window.dvConsentConfig = { lang: "he" };
          }, { lang, theme });
          const page = await context.newPage();
          await page.route(GA, (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
          await page.route(PROVE, (route) => route.fulfill({ status: 200, body: "" }));
          await page.route(/\/_vercel\//, (route) => route.fulfill({ status: 204, body: "" }));
          await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
          const skin = page.locator("[data-dv-consent-skin]");
          await skin.waitFor();
          await page.waitForTimeout(250);
          const text = await skin.locator("[data-dv-consent-text]").innerText();
          if (lang === "he") assert.match(text, /היי!/);
          else assert.match(text, /Hi!/);
          const lines = await lineCount(page);
          assert.ok(lines <= 2.2, `${theme} ${lang} ${width}x${height} is ${lines} lines`);
          await page.screenshot({ path: path.join(ART, `${theme}-${lang}-${width}x${height}.png`) });
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
});

test("revoke removes the ProveSource tag without a reload", { timeout: 60000 }, async () => {
  const { browser, page, hits, logs } = await launch({ prodHost: true, width: 1280, height: 800 });
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.locator('[data-dvc="accept"]').click();
    await page.waitForFunction(() => document.querySelector('script[src*="cdn.provesrc.com/provesrc.js"]'));
    const before = hits.filter((url) => PROVE.test(url)).length;
    assert.equal(before, 1);
    await page.evaluate(() => window.dvConsent.open());
    await page.locator('[data-dvc="reject"]').click();
    await page.waitForFunction(() => !document.querySelector('#dv-provesrc, script[src*="cdn.provesrc.com/provesrc.js"]'));
    await page.waitForTimeout(400);
    assert.equal(hits.filter((url) => PROVE.test(url)).length, before, "revoke does not request ProveSource again");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("the consent avatar sprite paints a frame", { timeout: 60000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844 });
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    const face = page.locator("[data-dv-consent-face]");
    await face.waitFor();
    await page.waitForTimeout(200);
    await face.screenshot({ path: path.join(ART, "avatar-face.png") });
    const opaque = await page.evaluate(async () => {
      const node = document.querySelector("[data-dv-consent-face]");
      const style = getComputedStyle(node);
      const match = /url\("?(.*?)"?\)/.exec(style.backgroundImage || "");
      if (!match || node.clientWidth < 8) return 0;
      const img = new Image();
      img.src = match[1];
      await img.decode();
      const size = style.backgroundSize.split(/\s+/).map((part) => parseFloat(part));
      const pos = style.backgroundPosition.split(/\s+/).map((part) => parseFloat(part));
      const canvas = document.createElement("canvas");
      canvas.width = node.clientWidth;
      canvas.height = node.clientHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, pos[0], pos[1], size[0], size[1]);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 16) count += 1;
      return count;
    });
    assert.ok(opaque > 20, `avatar painted ${opaque} opaque pixels`);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("200% zoom keeps the prompt text readable", { timeout: 60000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800 });
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.locator("[data-dv-consent-skin]").waitFor();
    await page.evaluate(() => { document.documentElement.style.zoom = "2"; });
    const readable = await page.evaluate(() => {
      const node = document.querySelector("[data-dv-consent-text]");
      const accept = document.querySelector('[data-dvc="accept"]');
      const reject = document.querySelector('[data-dvc="reject"]');
      const box = accept.getBoundingClientRect();
      return node.clientHeight > 0 && node.scrollHeight <= node.clientHeight + 2 && box.height >= 20 && reject.getBoundingClientRect().height >= 20;
    });
    assert.equal(readable, true);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

// Frame sequence of the reject flow, plus a gif when ffmpeg is available.
test("reject flow frames", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 1440, height: 900 });
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.locator("[data-dv-consent-skin]").waitFor();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(ART, "frame-01.png") });
    await page.locator('[data-dvc="reject"]').hover();
    await page.screenshot({ path: path.join(ART, "frame-02.png") });
    await page.locator('[data-dvc="reject"]').click();
    await page.locator("[data-dv-consent-skin]").waitFor({ state: "detached" });
    await page.screenshot({ path: path.join(ART, "frame-03.png") });
    const gif = spawnSync("ffmpeg", [
      "-y", "-framerate", "2",
      "-i", path.join(ART, "frame-%02d.png"),
      "-vf", "scale=640:-1:flags=lanczos",
      path.join(ART, "reject.gif"),
    ], { stdio: "ignore" });
    writeFileSync(path.join(ART, "gif-status.txt"), gif.status === 0 ? "gif" : "frames-only");
  } finally {
    await browser.close();
  }
});
