// The open Mini Dotan bubble stays locked to the pet while the page scrolls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { BASE, launch, realErrors } from "./lib.mjs";

const LOCK = [[375, 667], [390, 844], [844, 390], [820, 1180], [1280, 720]];
const FOOTER = [[375, 667], [390, 844], [844, 390], [1280, 720]];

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

function assertLock(samples, label) {
  assert.ok(samples.length > 4, `${label} recorded ${samples.length} frames`);
  const first = samples[0];
  for (let i = 0; i < samples.length; i++) {
    const dx = Math.abs(samples[i].dx - first.dx);
    const dy = Math.abs(samples[i].dy - first.dy);
    assert.ok(dx <= 1 && dy <= 1, `${label} frame ${i} drifted ${dx.toFixed(2)},${dy.toFixed(2)}`);
    if (i === 0) continue;
    const jump = Math.hypot(samples[i].dx - samples[i - 1].dx, samples[i].dy - samples[i - 1].dy);
    assert.ok(jump <= 2, `${label} frame ${i} jumped ${jump.toFixed(2)}px`);
  }
}

async function ready(page) {
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.locator("[data-dv-consent]").waitFor();
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; });
  await page.waitForTimeout(50);
}

async function watch(page) {
  await page.evaluate(() => {
    window.__samples = [];
    const tick = () => {
      const bubble = document.querySelector("[data-mini-dotan] [role=dialog]");
      const pet = document.querySelector("[data-mini-dotan] button[aria-label='Contact Dotan']");
      if (bubble && pet && !bubble.hasAttribute("hidden")) {
        const b = bubble.getBoundingClientRect();
        const p = pet.getBoundingClientRect();
        window.__samples.push({ dx: b.x - p.x, dy: b.y - p.y, by: b.bottom, py: p.bottom });
      }
      window.__raf = requestAnimationFrame(tick);
    };
    tick();
  });
}

async function stopWatch(page) {
  return page.evaluate(() => {
    cancelAnimationFrame(window.__raf);
    return window.__samples;
  });
}

async function touchFling(page, x, from, to) {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: from, id: 1 }] });
  for (let i = 1; i <= 6; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: from + ((to - from) * i) / 6, id: 1 }],
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

test("the bubble stays locked to Mini Dotan through scroll", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 375, height: 667, touch: true, consent: "prompt" });
  try {
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__cls += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    for (const [width, height] of LOCK) {
      await page.setViewportSize({ width, height });
      await ready(page);
      await page.locator("[data-hero-ctas][data-settled]").waitFor({ timeout: 4000 });
      const gap = await page.evaluate(() => {
        const bubble = document.querySelector("[data-mini-dotan] [role=dialog]").getBoundingClientRect();
        const tops = [...document.querySelectorAll("#top a")].map((el) => el.getBoundingClientRect().top);
        return Math.min(...tops) - bubble.bottom;
      });
      assert.ok(gap >= 12 - 0.5, `${width}x${height} settled gap ${gap}`);
      await page.evaluate(() => { window.__cls = 0; });
      const targets = await page.evaluate(() => ["[data-dvc='accept']", "[data-dvc='reject']", "[data-dvc='close']", "[data-dv-consent] a"].map((sel) => {
        const rect = document.querySelector(sel).getBoundingClientRect();
        return { sel, width: rect.width, height: rect.height };
      }));
      for (const target of targets) {
        assert.ok(target.width >= 44 && target.height >= 44, `${width}x${height} ${target.sel} is ${Math.round(target.width)}x${Math.round(target.height)}`);
      }
      await watch(page);
      await page.mouse.move(width * 0.3, height * 0.45);
      for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 500);
      for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -500);
      for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 1400);
      await touchFling(page, Math.min(80, width * 0.2), height * 0.7, height * 0.15);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.evaluate(() => window.scrollTo(0, 0));
      const samples = await stopWatch(page);
      assertLock(samples, `${width}x${height}`);
      const cls = await page.evaluate(() => window.__cls);
      assert.equal(cls, 0, `${width}x${height} CLS ${cls}`);
    }
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("scrolling during the hero entrance does not move the bubble off the pet", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, touch: true, consent: "prompt" });
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await page.locator("[data-dv-consent]").waitFor();
    const started = Date.now();
    for (const at of [0, 300, 800]) {
      const wait = started + at - Date.now();
      if (wait > 0) await page.waitForTimeout(wait);
      await watch(page);
      await page.mouse.wheel(0, 240);
      await page.mouse.wheel(0, -240);
      const samples = await stopWatch(page);
      const bubbleShift = Math.abs(samples[samples.length - 1].by - samples[0].by);
      assert.ok(bubbleShift <= 1, `entrance ${at}ms bubble moved ${bubbleShift.toFixed(2)}px`);
    }
  } finally {
    await browser.close();
  }
});

test("orientation changes place the bubble; a URL-bar resize does not move it", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 375, height: 667, consent: "prompt" });
  try {
    await ready(page);
    await page.locator("[data-hero-ctas][data-settled]").waitFor({ timeout: 4000 });
    await page.waitForTimeout(400);
    const before = await page.evaluate(() => {
      const bubble = document.querySelector("[data-mini-dotan] [role=dialog]").getBoundingClientRect();
      const pet = document.querySelector("[data-mini-dotan] button[aria-label='Contact Dotan']").getBoundingClientRect();
      return { stick: innerHeight - bubble.bottom, dy: bubble.y - pet.y, raise: getComputedStyle(document.querySelector("[data-mini-dotan]")).getPropertyValue("--bubble-raise") };
    });
    await page.setViewportSize({ width: 375, height: 597 });
    await page.waitForTimeout(250);
    const after = await page.evaluate(() => {
      const bubble = document.querySelector("[data-mini-dotan] [role=dialog]").getBoundingClientRect();
      const pet = document.querySelector("[data-mini-dotan] button[aria-label='Contact Dotan']").getBoundingClientRect();
      return { stick: innerHeight - bubble.bottom, dy: bubble.y - pet.y, raise: getComputedStyle(document.querySelector("[data-mini-dotan]")).getPropertyValue("--bubble-raise") };
    });
    assert.ok(Math.abs(before.stick - after.stick) <= 1, `URL bar moved the bubble ${before.stick} -> ${after.stick}`);
    assert.ok(Math.abs(before.dy - after.dy) <= 1);
    assert.equal(before.raise, after.raise);
    await page.setViewportSize({ width: 667, height: 375 });
    await page.waitForTimeout(400);
    await watch(page);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(200);
    assertLock(await stopWatch(page), "landscape");
    await page.setViewportSize({ width: 375, height: 667 });
  } finally {
    await browser.close();
  }
});

test("the keyboard offset applies only while an input in the bubble is focused", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, consent: "prompt" });
  try {
    await page.addInitScript(() => {
      const real = window.visualViewport;
      let cut = 0;
      const fake = {
        get height() { return Math.max(0, real.height - cut); },
        get width() { return real.width; },
        get offsetTop() { return real.offsetTop; },
        get pageTop() { return real.pageTop; },
        get pageLeft() { return real.pageLeft; },
        get scale() { return real.scale; },
        addEventListener: (type, fn, opts) => real.addEventListener(type, fn, opts),
        removeEventListener: (type, fn, opts) => real.removeEventListener(type, fn, opts),
        dispatchEvent: (event) => real.dispatchEvent(event),
      };
      window.__cutViewport = (px) => {
        cut = px;
        real.dispatchEvent(new Event("resize"));
      };
      Object.defineProperty(window, "visualViewport", { configurable: true, get: () => fake });
    });
    await ready(page);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("[data-mini-dotan]")).getPropertyValue("--keyboard").trim()), "0px");
    await page.evaluate(() => window.__cutViewport(280));
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("[data-mini-dotan]")).getPropertyValue("--keyboard").trim()), "0px");
    await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").click();
    await page.getByRole("dialog").getByLabel("Name", { exact: true }).focus();
    await page.evaluate(() => window.__cutViewport(280));
    await page.waitForTimeout(50);
    const lift = await page.evaluate(() => getComputedStyle(document.querySelector("[data-mini-dotan]")).getPropertyValue("--keyboard").trim());
    assert.equal(lift, "280px");
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("[data-mini-dotan]")).getPropertyValue("--keyboard").trim()), "0px");
  } finally {
    await browser.close();
  }
});

test("reduced motion places the bubble without a transition", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, consent: "prompt", reducedMotion: "reduce" });
  try {
    await ready(page);
    const duration = await page.evaluate(() => getComputedStyle(document.querySelector("[data-mini-dotan] [role=dialog]")).transitionDuration);
    assert.ok(parseFloat(duration) < 0.05, duration);
  } finally {
    await browser.close();
  }
});

test("an open bubble does not cover footer tap targets", { timeout: 90000 }, async () => {
  const { browser, page } = await launch({ width: 375, height: 667, consent: "prompt" });
  try {
    for (const [width, height] of FOOTER) {
      await page.setViewportSize({ width, height });
      await ready(page);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(100);
      const result = await page.evaluate(() => {
        const bubble = document.querySelector("[data-mini-dotan] [role=dialog]").getBoundingClientRect();
        const bubbleHeight = document.querySelector("[data-mini-dotan] [role=dialog]").offsetHeight;
        const pad = parseFloat(getComputedStyle(document.documentElement).paddingBottom) || 0;
        let area = 0;
        const hits = [];
        for (const node of document.querySelectorAll("footer a, footer button")) {
          const rect = node.getBoundingClientRect();
          const w = Math.max(0, Math.min(bubble.right, rect.right) - Math.max(bubble.left, rect.left));
          const h = Math.max(0, Math.min(bubble.bottom, rect.bottom) - Math.max(bubble.top, rect.top));
          if (w * h > 0) hits.push((node.textContent || node.getAttribute("aria-label") || "link").trim().slice(0, 24));
          area += w * h;
        }
        return { area, pad, bubbleHeight, hits };
      });
      assert.equal(result.area, 0, `${width}x${height} covers ${result.hits.join(", ")}`);
      assert.ok(result.pad + 1 >= result.bubbleHeight, `${width}x${height} pad ${result.pad} < bubble ${result.bubbleHeight}`);
    }
  } finally {
    await browser.close();
  }
});

test("scroll gifs, anchored, portrait and landscape", { timeout: 90000 }, async () => {
  for (const [width, height, name] of [[390, 844, "scroll-anchored-390x844"], [844, 390, "scroll-anchored-844x390"]]) {
    const { browser, page } = await launch({ width, height, touch: true, consent: "prompt" });
    const frames = path.join(ART, name);
    mkdirSync(frames, { recursive: true });
    try {
      await ready(page);
      const shot = async (i) => page.screenshot({ path: path.join(frames, `f-${String(i).padStart(2, "0")}.png`) });
      await shot(0);
      await page.mouse.move(width * 0.35, height * 0.4);
      for (let i = 1; i <= 3; i++) {
        await page.mouse.wheel(0, 900);
        await shot(i);
      }
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await shot(4);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(5);
      await touchFling(page, Math.min(90, width * 0.2), height * 0.72, height * 0.12);
      await page.waitForTimeout(120);
      await shot(6);
      const gif = spawnSync("ffmpeg", [
        "-y", "-framerate", "4",
        "-i", path.join(frames, "f-%02d.png"),
        "-vf", "scale=640:-1:flags=lanczos",
        path.join(ART, `${name}.gif`),
      ], { stdio: "ignore" });
      // GitHub's runner has no ffmpeg. The frames are still saved; local runs encode the gif.
      if (!gif.error) assert.equal(gif.status, 0, `${name} gif`);
    } finally {
      await browser.close();
    }
  }
});
