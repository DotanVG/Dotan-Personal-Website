// Speech-bubble tail follows Mini Dotan, and the known layout bugs stay fixed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { BASE, launch } from "./lib.mjs";

const VIEWPORTS = [[390, 844], [844, 390], [1280, 720]];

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

async function ready(page) {
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.locator("[data-dv-consent]").waitFor();
  await page.waitForTimeout(200);
}

async function dragPet(page, x, y) {
  const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
  const box = await pet.boundingBox();
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(startX + (x - startX) * i / steps, startY + (y - startY) * i / steps);
  }
  return { up: () => page.mouse.up() };
}

function measure() {
  const pet = document.querySelector("[data-mini-dotan] button[aria-label='Contact Dotan']").getBoundingClientRect();
  const bubble = document.querySelector("[data-mini-dotan] [role=dialog]").getBoundingClientRect();
  const side = document.querySelector("[data-mini-dotan] [role=dialog]").getAttribute("data-tail-side");
  const tail = document.querySelector("[data-mini-dotan] .tail, [data-mini-dotan] [class*=tail]");
  const tipBox = tail ? tail.getBoundingClientRect() : bubble;
  const tip = side === "bottom"
    ? { x: tipBox.x + tipBox.width / 2, y: tipBox.bottom }
    : side === "top"
      ? { x: tipBox.x + tipBox.width / 2, y: tipBox.top }
      : side === "left"
        ? { x: tipBox.left, y: tipBox.y + tipBox.height / 2 }
        : { x: tipBox.right, y: tipBox.y + tipBox.height / 2 };
  const center = { x: pet.x + pet.width / 2, y: pet.y + pet.height / 2 };
  const dx = center.x - tip.x;
  const dy = center.y - tip.y;
  const expected = { top: -Math.PI / 2, bottom: Math.PI / 2, left: Math.PI, right: 0 }[side];
  let delta = Math.atan2(dy, dx) - expected;
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  const sepX = Math.max(0, Math.max(bubble.x - pet.right, pet.x - bubble.right));
  const sepY = Math.max(0, Math.max(bubble.y - pet.bottom, pet.y - bubble.bottom));
  const overlap = !(bubble.right <= pet.left || bubble.left >= pet.right || bubble.bottom <= pet.top || bubble.top >= pet.bottom);
  const nearest = Math.min(
    Math.abs(tip.x - pet.left), Math.abs(tip.x - pet.right),
    Math.abs(tip.y - pet.top), Math.abs(tip.y - pet.bottom),
  );
  return {
    side,
    bubble: [Math.round(bubble.x), Math.round(bubble.y), Math.round(bubble.right), Math.round(bubble.bottom)],
    pet: [Math.round(pet.x), Math.round(pet.y), Math.round(pet.width), Math.round(pet.height)],
    gap: overlap ? 0 : Math.hypot(sepX, sepY),
    aim: Math.abs(delta) * 180 / Math.PI,
    tip: nearest,
    inView: bubble.left >= 8 && bubble.top >= 8 && bubble.right <= innerWidth - 8 && bubble.bottom <= innerHeight - 8,
    overlap,
  };
}

test("the tail follows Mini Dotan around the screen", { timeout: 180000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, consent: "prompt" });
  try {
    for (const [width, height] of VIEWPORTS) {
      await page.setViewportSize({ width, height });
      await ready(page);
      const spots = [
        [24, 80], [width / 2, 80], [width - 24, 80],
        [24, height / 2], [width - 24, height / 2],
        [24, height - 24], [width / 2, height - 24], [width - 24, height - 24],
      ];
      const flush = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const attached = (sample, where) => {
        assert.ok(["top", "bottom", "left", "right"].includes(sample.side), `${width} side ${sample.side} ${where}`);
        assert.ok(sample.inView, `${width}x${height} bubble left the viewport ${where} ${JSON.stringify(sample)}`);
        assert.equal(sample.overlap, false, `${width} overlaps the pet ${where}`);
        assert.ok(sample.gap >= 6 && sample.gap <= 12, `${width} gap ${sample.gap.toFixed(1)} ${where} ${JSON.stringify(sample)}`);
        assert.ok(sample.aim <= 15, `${width} aim ${sample.aim.toFixed(1)} ${where} ${JSON.stringify(sample)}`);
        assert.ok(sample.tip <= 6, `${width} tip ${sample.tip.toFixed(1)}px ${where}`);
      };
      for (const [x, y] of spots) {
        const drag = await dragPet(page, x, y);
        await flush();
        const held = await page.evaluate(measure);
        attached(held, `while held at ${x},${y}`);
        await drag.up();
        await flush();
        const released = await page.evaluate(measure);
        const parked = await page.evaluate(() => {
          const bubble = document.querySelector("[data-mini-dotan] [role=dialog]").getBoundingClientRect();
          const tops = [...document.querySelectorAll("#top a")].map((el) => el.getBoundingClientRect().top);
          return tops.length > 0 && Math.min(...tops) - bubble.bottom >= 8;
        });
        assert.ok(["top", "bottom", "left", "right"].includes(released.side), `${width} side ${released.side}`);
        assert.ok(released.inView, `${width} left the viewport on release ${JSON.stringify(released)}`);
        assert.equal(released.overlap, false, `${width} overlaps the pet on release`);
        assert.ok(released.aim <= 15, `${width} aim ${released.aim.toFixed(1)} on release ${JSON.stringify(released)}`);
        if (!parked) attached(released, `on release toward ${x},${y}`);
        await page.waitForTimeout(400);
        const settled = await page.evaluate(measure);
        if (!parked) attached(settled, `after release toward ${x},${y}`);
        const slide = Math.hypot(settled.bubble[0] - released.bubble[0], settled.bubble[1] - released.bubble[1]);
        assert.ok(slide <= 1, `${width} bubble slid ${slide.toFixed(1)}px after release`);
      }
    }
  } finally {
    await browser.close();
  }
});

test("a slow drag flips the tail side at most once", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, consent: "prompt" });
  try {
    await ready(page);
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    const box = await pet.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    let flips = 0;
    let side = await page.evaluate(() => document.querySelector("[data-tail-side]").getAttribute("data-tail-side"));
    for (let y = box.y; y > 70; y -= 16) {
      await page.mouse.move(box.x + box.width / 2, y);
      const next = await page.evaluate(() => document.querySelector("[role=dialog]").getAttribute("data-tail-side"));
      const m = await page.evaluate(measure);
      assert.ok(m.inView, "bubble left the viewport during the drag");
      if (next !== side) flips += 1;
      side = next;
    }
    await page.mouse.up();
    assert.ok(flips <= 1, `flipped ${flips} times`);
  } finally {
    await browser.close();
  }
});

test("tapping Mini Dotan closes the bubble without a consent choice", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, consent: "prompt" });
  try {
    await ready(page);
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    await pet.click();
    await page.getByRole("dialog").getByLabel("Name", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.dvConsent.get()), null);
    await pet.click();
    await page.locator("[data-mini-dotan] [role=dialog]").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => window.dvConsent.get()), null);
    assert.equal(await page.evaluate(() => window.dvConsent.prompting), true);
  } finally {
    await browser.close();
  }
});

test("keyboard keeps the email field and Send on screen", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 360, height: 640, consent: "prompt" });
  try {
    await page.addInitScript(() => {
      const real = window.visualViewport;
      let cut = 0;
      const fake = {
        get height() { return Math.max(120, real.height - cut); },
        get width() { return real.width; },
        get offsetTop() { return 0; },
        get pageTop() { return real.pageTop; },
        get pageLeft() { return real.pageLeft; },
        get scale() { return real.scale; },
        addEventListener: (type, fn, opts) => real.addEventListener(type, fn, opts),
        removeEventListener: (type, fn, opts) => real.removeEventListener(type, fn, opts),
        dispatchEvent: (event) => real.dispatchEvent(event),
      };
      window.__cutViewport = (px) => { cut = px; real.dispatchEvent(new Event("resize")); };
      Object.defineProperty(window, "visualViewport", { configurable: true, get: () => fake });
    });
    await ready(page);
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    await pet.click();
    await page.getByRole("dialog").getByLabel("Email", { exact: true }).focus();
    await page.evaluate(() => window.__cutViewport(280));
    await page.waitForTimeout(80);
    const seen = await page.evaluate(() => {
      const limit = window.visualViewport.height;
      const box = (el) => el.getBoundingClientRect();
      const email = box(document.querySelector("[role=dialog] input[type=email], [role=dialog] input[name=email]"));
      const send = box([...document.querySelectorAll("[role=dialog] button")].find((node) => /send/i.test(node.textContent || "")));
      const height = getComputedStyle(document.querySelector("[data-mini-dotan]")).getPropertyValue("--available-height").trim();
      return { limit, email: email.bottom, send: send.bottom, height };
    });
    assert.ok(seen.email <= seen.limit + 1 && seen.email > 0, `email bottom ${seen.email} vs ${seen.limit}`);
    assert.ok(seen.send <= seen.limit + 1 && seen.send > 0, `send bottom ${seen.send} vs ${seen.limit}`);
    assert.equal(Number.parseFloat(seen.height), seen.limit);
  } finally {
    await browser.close();
  }
});

test("a modest height change does not drift the bubble, and touch entrance CLS is zero", { timeout: 90000 }, async () => {
  const { browser, page } = await launch({ width: 844, height: 390, consent: "prompt" });
  try {
    await ready(page);
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => {
      const bubble = document.querySelector("[role=dialog]").getBoundingClientRect();
      const pet = document.querySelector("[aria-label='Contact Dotan']").getBoundingClientRect();
      return { dx: bubble.x - pet.x, dy: bubble.y - pet.y };
    });
    await page.setViewportSize({ width: 844, height: 530 });
    await page.waitForTimeout(100);
    const after = await page.evaluate(() => {
      const bubble = document.querySelector("[role=dialog]").getBoundingClientRect();
      const pet = document.querySelector("[aria-label='Contact Dotan']").getBoundingClientRect();
      return { dx: bubble.x - pet.x, dy: bubble.y - pet.y };
    });
    assert.ok(Math.abs(before.dx - after.dx) <= 0.5 && Math.abs(before.dy - after.dy) <= 0.5, `drift ${after.dx - before.dx},${after.dy - before.dy}`);
  } finally {
    await browser.close();
  }

  for (const [width, height] of [[320, 568], [375, 667], [390, 844]]) {
    const ctx = await launch({ width, height, mobile: true, consent: "prompt" });
    try {
      await ctx.page.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__cls += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      await ctx.page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      await ctx.page.locator("[data-mini-dotan]").waitFor();
      await ctx.page.waitForTimeout(1800);
      const cls = await ctx.page.evaluate(() => window.__cls);
      assert.ok(cls === 0, `${width}x${height} CLS ${cls}`);
    } finally {
      await ctx.browser.close();
    }
  }
});

test("drag gifs at phone and desktop", { timeout: 90000 }, async () => {
  for (const [width, height, name] of [[390, 844, "tail-drag-390x844"], [1280, 720, "tail-drag-1280x720"]]) {
    const { browser, page } = await launch({ width, height, consent: "prompt" });
    const frames = path.join(ART, name);
    mkdirSync(frames, { recursive: true });
    try {
      await ready(page);
      const spots = [[width - 40, height - 40], [40, height - 40], [40, 90], [width - 40, 90]];
      let i = 0;
      for (const [x, y] of spots) {
        const drag = await dragPet(page, x, y);
        await page.screenshot({ path: path.join(frames, `f-${String(i).padStart(2, "0")}.png`) });
        i += 1;
        await drag.up();
        await page.waitForTimeout(200);
        await page.screenshot({ path: path.join(frames, `f-${String(i).padStart(2, "0")}.png`) });
        i += 1;
      }
      const gif = spawnSync("ffmpeg", [
        "-y", "-framerate", "2",
        "-i", path.join(frames, "f-%02d.png"),
        "-vf", "scale=720:-1:flags=lanczos",
        path.join(ART, `${name}.gif`),
      ], { stdio: "ignore" });
      if (!gif.error) assert.equal(gif.status, 0, `${name} gif`);
    } finally {
      await browser.close();
    }
  }
});
