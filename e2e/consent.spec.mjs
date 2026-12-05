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
  [320, 568], [360, 640], [375, 667], [390, 844], [412, 915], [430, 932],
  [667, 375], [844, 390], [1280, 720], [1440, 900],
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
    const skin = page.locator("[data-dv-consent]");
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
    assert.equal(await page.locator("[data-dv-consent]").count(), 0, "no re-prompt after navigation");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    assert.equal(await page.locator("[data-dv-consent]").count(), 0, "no re-prompt on refresh");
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
    await page.locator("[data-dv-consent]").waitFor();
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
    assert.equal(await frame.locator("[data-dv-consent]").count(), 0);
    assert.match(await frame.locator("h1").innerText(), /Dotan/);
    await page.waitForTimeout(1000);
    assert.equal(gaHits(hits).length, 0);
    assert.equal(hits.filter((url) => PROVE.test(url)).length, 0);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

async function bubbleLayout(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      const box = el.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height, text: (el.textContent || "").trim().slice(0, 28) };
    };
    const bubble = rect(document.querySelector("[data-mini-dotan] [role=dialog]"));
    const ctas = [...document.querySelectorAll("#top a")].map(rect);
    return {
      bubble,
      ctas,
      brand: rect(document.querySelector("header a")),
      pet: rect(document.querySelector("[data-mini-dotan] button[aria-label='Contact Dotan']")),
    };
  });
}

function assertBubbleClears(layout, label) {
  const bottom = layout.bubble.y + layout.bubble.height;
  let nearest = layout.ctas[0];
  let distance = Infinity;
  for (const cta of layout.ctas) {
    const gap = Math.abs(cta.y - bottom);
    if (gap < distance) {
      distance = gap;
      nearest = cta;
    }
  }
  const clearance = nearest.y - bottom;
  assert.ok(
    clearance >= 8 - 0.5,
    `${label} bubble bottom ${bottom.toFixed(1)} is ${clearance.toFixed(1)}px from "${nearest.text}" top ${nearest.y.toFixed(1)}`,
  );
  let covered = 0;
  for (const cta of layout.ctas) covered += overlapArea(layout.bubble, cta);
  assert.equal(covered, 0, `${label} covers ${covered}px of hero CTAs`);
  assert.equal(overlapArea(layout.bubble, layout.brand), 0, `${label} covers the header brand`);
  assert.equal(overlapArea(layout.bubble, layout.pet), 0, `${label} covers the pet`);
  return { bottom, clearance, nearest: nearest.text, covered };
}

test("Mini Dotan covers none of the hero CTAs", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1440, height: 900 });
  const rows = [];
  try {
    await page.addInitScript(() => localStorage.removeItem("dv-consent"));
    for (const [width, height] of VIEWPORTS) {
      await page.setViewportSize({ width, height });
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      await page.locator("[data-dv-consent]").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.locator("[data-hero-ctas][data-settled]").waitFor({ timeout: 4000 });
      const label = `${width}x${height}`;
      await page.waitForFunction(() => {
        const bubble = document.querySelector("[data-mini-dotan] [role=dialog]");
        const ctas = [...document.querySelectorAll("#top a")];
        if (!bubble || bubble.hasAttribute("hidden") || !ctas.length) return false;
        const bottom = bubble.getBoundingClientRect().bottom;
        let nearest = Infinity;
        let distance = Infinity;
        for (const cta of ctas) {
          const top = cta.getBoundingClientRect().top;
          const gap = Math.abs(top - bottom);
          if (gap < distance) {
            distance = gap;
            nearest = top;
          }
        }
        return bottom <= nearest - 8 + 0.5;
      });
      const consent = await bubbleLayout(page);
      const consentRow = assertBubbleClears(consent, `${label} consent`);
      const lines = await lineCount(page);
      const targets = await page.evaluate(() => ["[data-dvc='accept']", "[data-dvc='reject']", "[data-dvc='close']", "[data-dv-consent] a"].map((sel) => {
        const rect = document.querySelector(sel).getBoundingClientRect();
        return { sel, width: rect.width, height: rect.height };
      }));
      for (const target of targets) {
        assert.ok(target.width >= 44 && target.height >= 44, `${label} ${target.sel} is ${target.width}x${target.height}`);
      }
      assert.ok(lines <= 8, `${label} copy is ${lines} lines`);
      await page.locator('[data-dvc="reject"]').click();
      await page.locator("[data-dv-consent]").waitFor({ state: "detached" });
      await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").click();
      await page.getByRole("dialog", { name: "Contact Dotan" }).waitFor();
      await page.waitForFunction(() => {
        const bubble = document.querySelector("[data-mini-dotan] [role=dialog]");
        const ctas = [...document.querySelectorAll("#top a")];
        if (!bubble || bubble.hasAttribute("hidden") || !ctas.length) return false;
        const box = bubble.getBoundingClientRect();
        let overlap = 0;
        let minGap = Infinity;
        for (const cta of ctas) {
          const rect = cta.getBoundingClientRect();
          const width = Math.max(0, Math.min(box.right, rect.right) - Math.max(box.left, rect.left));
          const height = Math.max(0, Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top));
          overlap += width * height;
          if (width > 0) minGap = Math.min(minGap, rect.top - box.bottom);
        }
        return overlap === 0 && minGap >= 8 - 0.5;
      });
      await page.waitForTimeout(220);
      const form = await bubbleLayout(page);
      const formRow = assertBubbleClears(form, `${label} contact`);
      rows.push({ viewport: label, consent: consentRow, contact: formRow, lines: Number(lines.toFixed(2)) });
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
    await esc.page.locator("[data-dv-consent]").waitFor();
    await esc.page.locator("[data-dvc='close']").focus();
    await esc.page.keyboard.press("Escape");
    await esc.page.waitForFunction(() => window.dvConsent.get() === "denied");
    await esc.page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Contact Dotan");
    assert.equal(await esc.page.locator("[data-dv-consent]").count(), 0);
    assert.equal(gaHits(esc.hits).length, 0);
    assert.deepEqual(realErrors(esc.logs), []);
  } finally {
    await esc.browser.close();
  }

  const keys = await launch({ width: 1280, height: 800 });
  try {
    await keys.page.goto(BASE, { waitUntil: "domcontentloaded" });
    await keys.page.locator("[data-dv-consent]").waitFor();
    assert.equal(await keys.page.locator("[data-mini-dotan] [role='dialog']").getAttribute("aria-live"), "polite");
    const stolen = await keys.page.evaluate(() => document.activeElement?.closest?.("[data-dv-consent]") != null);
    assert.equal(stolen, false, "the prompt does not take focus on load");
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
    await keys.page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Contact Dotan");
    assert.equal(await keys.page.locator("[data-dv-consent]").count(), 0);
    assert.equal(gaHits(keys.hits).length, 0);
    assert.deepEqual(realErrors(keys.logs), []);
  } finally {
    await keys.browser.close();
  }
});

const ENTRANCE = [[375, 667], [390, 844], [360, 740], [320, 568], [412, 915], [430, 932]];
const ENTRANCE_AT = [0, 300, 800, 1500, 3000];

test("bubble stays 8px above hero CTAs through the entrance", { timeout: 120000 }, async () => {
  const { browser, page } = await launch({ width: 375, height: 667 });
  const rows = [];
  try {
    await page.addInitScript(() => localStorage.removeItem("dv-consent"));
    for (const [width, height] of ENTRANCE) {
      await page.setViewportSize({ width, height });
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      await page.locator("[data-dv-consent]").waitFor();
      const started = Date.now();
      for (const at of ENTRANCE_AT) {
        const wait = started + at - Date.now();
        if (wait > 0) await page.waitForTimeout(wait);
        const sample = await page.evaluate(() => {
          const bubble = document.querySelector("[data-mini-dotan] [role=dialog]");
          const ctas = [...document.querySelectorAll("#top a")];
          if (!bubble || bubble.hasAttribute("hidden") || bubble.getBoundingClientRect().height < 8 || !ctas.length) return null;
          const box = bubble.getBoundingClientRect();
          let nearestTop = 0;
          let distance = Infinity;
          let overlap = 0;
          for (const cta of ctas) {
            const rect = cta.getBoundingClientRect();
            const gap = Math.abs(rect.top - box.bottom);
            if (gap < distance) {
              distance = gap;
              nearestTop = rect.top;
            }
            const width = Math.max(0, Math.min(box.right, rect.right) - Math.max(box.left, rect.left));
            const height = Math.max(0, Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top));
            overlap += width * height;
          }
          return { gap: nearestTop - box.bottom, overlap };
        });
        assert.ok(sample, `${width}x${height} at ${at}ms has a bubble`);
        assert.ok(sample.gap >= 8 - 0.5, `${width}x${height} at ${at}ms gap is ${sample.gap.toFixed(2)}px`);
        assert.equal(sample.overlap, 0, `${width}x${height} at ${at}ms overlaps ${sample.overlap}px`);
        rows.push({ viewport: `${width}x${height}`, at, gap: sample.gap, overlap: sample.overlap });
      }
    }
    writeFileSync(path.join(ART, "entrance-gap.json"), JSON.stringify(rows, null, 2));
  } finally {
    await browser.close();
  }
});

test("Escape in the contact form keeps the draft and the consent choice", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 1280, height: 800 });
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.locator("[data-dv-consent]").waitFor();
    await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").click();
    const dialog = page.getByRole("dialog");
    const name = dialog.getByLabel("Name", { exact: true });
    await name.fill("Ada");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => window.dvConsent.prompting), true);
    assert.equal(await page.evaluate(() => window.dvConsent.get()), null);
    assert.equal(await name.inputValue(), "Ada");
    await page.locator("[data-dvc='reject']").focus();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.dvConsent.get() === "denied");
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Contact Dotan");
  } finally {
    await browser.close();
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
          const skin = page.locator("[data-dv-consent]");
          await skin.waitFor();
          await page.waitForTimeout(250);
          const text = await skin.locator("[data-dv-consent-text]").innerText();
          if (lang === "he") assert.match(text, /היי!/);
          else assert.match(text, /Hi!/);
          const lines = await lineCount(page);
          assert.ok(lines <= 8, `${theme} ${lang} ${width}x${height} is ${lines} lines`);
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

test("the existing Mini Dotan sprite paints and there is no second avatar", { timeout: 60000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844 });
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    assert.equal(await page.locator("[data-dv-consent-face]").count(), 0);
    const face = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan'] span").first();
    await face.waitFor();
    await page.waitForTimeout(200);
    await face.screenshot({ path: path.join(ART, "avatar-face.png") });
    const opaque = await page.evaluate(async () => {
      const node = document.querySelector("[data-mini-dotan] button[aria-label='Contact Dotan'] span");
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
    await page.locator("[data-dv-consent]").waitFor();
    await page.evaluate(() => { document.documentElement.style.zoom = "2"; });
    const readable = await page.evaluate(() => {
      const node = document.querySelector("[data-dv-consent-text]");
      const accept = document.querySelector('[data-dvc="accept"]');
      const reject = document.querySelector('[data-dvc="reject"]');
      const box = accept.getBoundingClientRect();
      const rejectBox = reject.getBoundingClientRect();
      const close = document.querySelector("[data-dvc='close']").getBoundingClientRect();
      return node.clientHeight > 0 && box.width >= 44 && box.height >= 44 && rejectBox.width >= 44 && rejectBox.height >= 44 && close.width >= 44 && close.height >= 44;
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
    await page.locator("[data-dv-consent]").waitFor();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(ART, "frame-01.png") });
    await page.locator('[data-dvc="reject"]').hover();
    await page.screenshot({ path: path.join(ART, "frame-02.png") });
    await page.locator('[data-dvc="reject"]').click();
    await page.locator("[data-dv-consent]").waitFor({ state: "detached" });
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

test("hero boxes do not move between a pending prompt and a stored choice", { timeout: 60000 }, async () => {
  const pending = await launch({ width: 1440, height: 900 });
  let openBoxes;
  try {
    await pending.page.goto(BASE, { waitUntil: "domcontentloaded" });
    await pending.page.locator("[data-dv-consent]").waitFor();
    openBoxes = await pending.page.evaluate(() => {
      const rect = (sel) => {
        const node = document.querySelector(sel);
        const box = node.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      };
      return { top: rect("#top"), cta: rect("#top a[href='#contact']"), brand: rect("header a") };
    });
  } finally {
    await pending.browser.close();
  }
  const stored = await launch({ width: 1440, height: 900 });
  try {
    await stored.page.addInitScript(() => {
      localStorage.setItem("dv-consent", JSON.stringify({ v: 2, analytics: "denied", at: "2026-12-05T00:00:00.000Z" }));
    });
    await stored.page.goto(BASE, { waitUntil: "domcontentloaded" });
    await stored.page.locator("[data-mini-dotan]").waitFor();
    await stored.page.waitForTimeout(300);
    assert.equal(await stored.page.locator("[data-dv-consent]").count(), 0);
    const closed = await stored.page.evaluate(() => {
      const rect = (sel) => {
        const node = document.querySelector(sel);
        const box = node.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      };
      return { top: rect("#top"), cta: rect("#top a[href='#contact']"), brand: rect("header a") };
    });
    for (const key of ["top", "cta", "brand"]) {
      for (const edge of ["x", "y", "width", "height"]) {
        assert.ok(Math.abs(openBoxes[key][edge] - closed[key][edge]) <= 1, `${key}.${edge} shifted`);
      }
    }
  } finally {
    await stored.browser.close();
  }
});

test("after a choice the pet contact bubble still opens", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 1280, height: 800 });
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.locator("[data-dv-consent]").waitFor();
    await page.locator('[data-dvc="reject"]').click();
    await page.locator("[data-dv-consent]").waitFor({ state: "detached" });
    await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").click();
    await page.getByRole("dialog", { name: "Contact Dotan" }).waitFor();
    await page.getByRole("dialog", { name: "Contact Dotan" }).getByLabel("Name", { exact: true }).waitFor();
  } finally {
    await browser.close();
  }
});
