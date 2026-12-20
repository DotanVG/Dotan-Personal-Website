// Speech-bubble tail follows Mini Dotan, and the known layout bugs stay fixed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { BASE, OUT, launch } from "./lib.mjs";

const VIEWPORTS = [[390, 844], [844, 390], [1280, 720]];

const ART = OUT;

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
  const steps = 3;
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

test("the tail follows Mini Dotan around the screen", { timeout: 300000 }, async () => {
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
        assert.ok(["top", "bottom", "left", "right"].includes(released.side), `${width} side ${released.side}`);
        assert.ok(released.inView, `${width} left the viewport on release ${JSON.stringify(released)}`);
        assert.equal(released.overlap, false, `${width} overlaps the pet on release`);
        assert.ok(released.aim <= 15, `${width} aim ${released.aim.toFixed(1)} on release ${JSON.stringify(released)}`);
        attached(released, `on release toward ${x},${y}`);
        await page.waitForTimeout(400);
        const settled = await page.evaluate(measure);
        attached(settled, `after release toward ${x},${y}`);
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

test("tapping Mini Dotan keeps consent open without revealing the form", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, consent: "prompt" });
  try {
    await ready(page);
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    const before = await pet.boundingBox();
    await pet.click();
    await page.locator("[data-dv-consent]").waitFor();
    assert.equal(await page.getByRole("dialog").getByRole("textbox", { name: "Name", exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => window.dvConsent.get()), null);
    await pet.click();
    await page.getByRole("dialog").waitFor();
    assert.deepEqual(await pet.boundingBox(), before, "pet taps never move him");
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
    await page.locator("[data-dvc='reject']").click();
    await pet.click();
    await page.getByRole("dialog").getByLabel("Email", { exact: true }).focus();
    await page.evaluate(() => window.__cutViewport(280));
    await page.waitForTimeout(80);
    const emailSeen = await page.getByRole("dialog").getByLabel("Email", { exact: true }).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= visualViewport.height;
    });
    assert.equal(emailSeen, true, "focused Email remains visible above the keyboard");
    await page.getByRole("dialog").getByRole("button", { name: "Send message" }).scrollIntoViewIfNeeded();
    const seen = await page.evaluate(() => {
      const limit = window.visualViewport.height;
      const box = (el) => el.getBoundingClientRect();
      const send = box([...document.querySelectorAll("[role=dialog] button")].find((node) => /send/i.test(node.textContent || "")));
      const height = getComputedStyle(document.querySelector("[data-mini-dotan]")).getPropertyValue("--available-height").trim();
      return { limit, send: send.bottom, height };
    });
    assert.ok(seen.send <= seen.limit + 1 && seen.send > 0, `send bottom ${seen.send} vs ${seen.limit}`);
    assert.equal(Number.parseFloat(seen.height), seen.limit);
  } finally {
    await browser.close();
  }
});

test("a modest height change does not drift the bubble, and touch entrance CLS is zero", { timeout: 120000 }, async () => {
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
      const runs = width === 320 ? 10 : 1;
      for (let run = 0; run < runs; run += 1) {
        await ctx.page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
        await ctx.page.locator("[data-mini-dotan]").waitFor();
        await ctx.page.waitForTimeout(1800);
        const cls = await ctx.page.evaluate(() => window.__cls);
        assert.ok(cls === 0, `${width}x${height} run ${run + 1} CLS ${cls}`);
        await ctx.page.evaluate(() => { window.__cls = 0; });
      }
    } finally {
      await ctx.browser.close();
    }
  }
});

test("short landscape keeps Accept and No thanks on screen", { timeout: 90000 }, async () => {
  const { browser, page } = await launch({ width: 844, height: 390, consent: "prompt" });
  try {
    const check = async (where) => {
      const result = await page.evaluate(() => {
        const view = { width: innerWidth, height: innerHeight };
        return ["accept", "reject"].map((name) => {
          const button = document.querySelector(`[data-dvc="${name}"]`);
          const rect = button.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          const visible = rect.top >= 0 && rect.left >= 0 && rect.bottom <= view.height && rect.right <= view.width && rect.height >= 44 && rect.width >= 44;
          return { name, visible, hit: !!(hit && button.contains(hit)), top: rect.top, bottom: rect.bottom };
        });
      });
      for (const button of result) {
        assert.ok(button.visible && button.hit, `${where} ${button.name} ${JSON.stringify(button)}`);
      }
    };
    for (const [width, height] of [[844, 390], [667, 375], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await ready(page);
      await check(`${width}x${height} default`);
      const drag = await dragPet(page, 48, height / 2);
      await drag.up();
      await page.waitForTimeout(300);
      await check(`${width}x${height} after drag`);
    }
  } finally {
    await browser.close();
  }
});

test("the tail flips at most once across a threshold and ignores a wiggle", { timeout: 90000 }, async () => {
  const { browser, page } = await launch({ width: 1440, height: 900, consent: "prompt" });
  try {
    const line = (from, to, count) => Array.from({ length: count }, (_, i) => [
      from[0] + (to[0] - from[0]) * i / (count - 1),
      from[1] + (to[1] - from[1]) * i / (count - 1),
    ]);
    const sweep = async (points) => {
      const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
      const box = await pet.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      let flips = 0;
      let side = null;
      let previous = null;
      const seen = [];
      for (const [x, y] of points) {
        await page.mouse.move(x, y);
        const sample = await page.evaluate(measure);
        if (side && sample.side !== side) {
          flips += 1;
          assert.equal(seen.includes(sample.side), false, `flipped back to ${sample.side}`);
          seen.push(sample.side);
        } else if (previous && sample.side === side) {
          const bubbleJump = Math.hypot(sample.bubble[0] - previous.bubble[0], sample.bubble[1] - previous.bubble[1]);
          const petJump = Math.hypot(sample.pet[0] - previous.pet[0], sample.pet[1] - previous.pet[1]);
          assert.ok(bubbleJump <= petJump + 2, `jump ${bubbleJump.toFixed(1)} vs pet ${petJump.toFixed(1)}`);
        }
        if (!side) seen.push(sample.side);
        side = sample.side;
        previous = sample;
      }
      await page.mouse.up();
      return flips;
    };
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await ready(page);
      const vertical = await sweep(line([width / 2, 90], [width / 2, height - 80], 8));
      assert.ok(vertical <= 2, `${width} vertical flips ${vertical}`);
      const back = await sweep(line([width / 2, height - 80], [width / 2, 90], 8));
      assert.ok(back <= 2, `${width} vertical return flips ${back}`);
      const horizontal = await sweep(line([40, height * 0.75], [width - 40, height * 0.75], 8));
      assert.ok(horizontal <= 2, `${width} horizontal flips ${horizontal}`);
      const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
      const box = await pet.boundingBox();
      const origin = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(origin[0], origin[1]);
      await page.mouse.down();
      let wiggles = 0;
      let side = await page.evaluate(() => document.querySelector("[role=dialog]").getAttribute("data-tail-side"));
      for (const delta of [3, -3, 10, -10]) {
        await page.mouse.move(origin[0] + delta, origin[1]);
        const next = await page.evaluate(() => document.querySelector("[role=dialog]").getAttribute("data-tail-side"));
        if (next !== side) wiggles += 1;
        side = next;
      }
      await page.mouse.up();
      assert.equal(wiggles, 0, `${width} wiggle flips ${wiggles}`);
    }
  } finally {
    await browser.close();
  }
});

test("closing the keyboard restores the bubble beside the pet", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 375, height: 667, consent: "prompt" });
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
    await page.locator("[data-dvc='reject']").click();
    await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").click();
    await page.getByRole("dialog").getByLabel("Email", { exact: true }).focus();
    await page.evaluate(() => window.__cutViewport(280));
    await page.waitForTimeout(100);
    await page.evaluate(() => window.__cutViewport(0));
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForTimeout(200);
    const sample = await page.evaluate(measure);
    const keyboard = await page.evaluate(() => getComputedStyle(document.querySelector("[data-mini-dotan]")).getPropertyValue("--keyboard").trim());
    assert.equal(keyboard, "", "keyboard lift was removed; only the bubble adapts");
    const petBeforeClose = sample.pet;
    await page.getByRole("button", { name: "Close contact form" }).click();
    const petAfterClose = await page.locator("button[aria-label='Contact Dotan']").boundingBox();
    assert.deepEqual([Math.round(petAfterClose.x), Math.round(petAfterClose.y), Math.round(petAfterClose.width), Math.round(petAfterClose.height)], petBeforeClose, "bubble close leaves pet in place");
    assert.ok(sample.inView, JSON.stringify(sample));
  } finally {
    await browser.close();
  }
});

test("Repeated pet taps leave consent open and toggle contact without losing the draft", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, consent: "prompt" });
  try {
    await ready(page);
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    assert.equal(await page.getByRole("dialog").getByRole("textbox", { name: "Name", exact: true }).count(), 0);
    await page.locator("[data-dvc='accept']").waitFor();
    const before = await pet.boundingBox();
    for (let i = 0; i < 3; i++) await pet.click();
    await page.locator("[data-dvc='accept']").waitFor();
    assert.equal(await page.getByRole("dialog").getByRole("textbox", { name: "Name", exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => window.dvConsent.get()), null);
    assert.deepEqual(await pet.boundingBox(), before);
    await page.locator("[data-dvc='reject']").click();
    await pet.click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Name", { exact: true }).fill("Draft survives taps");
    await pet.click();
    await form.waitFor({ state: "hidden" });
    assert.deepEqual(await pet.boundingBox(), before, "closing contact does not move the pet");
    await pet.click();
    await form.waitFor({ state: "visible" });
    assert.equal(await form.getByLabel("Name", { exact: true }).inputValue(), "Draft survives taps");
    assert.deepEqual(await pet.boundingBox(), before);
  } finally {
    await browser.close();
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

test("drag closes only the contact bubble; next tap opens at the current corner and keeps the draft", { timeout: 60000 }, async () => {
  for (const browserName of ["chromium", "webkit"]) {
    const { browser, page } = await launch({ width: 390, height: 844, browserName, consent: "prompt" });
    try {
      await ready(page);
      const dock = page.locator("[data-mini-dotan]");
      const pet = dock.getByRole("button", { name: "Contact Dotan", exact: true });
      const consent = page.locator("[data-dv-consent]");
      await (await dragPet(page, 35, 125)).up();
      await consent.waitFor();
      assert.equal(await dock.getAttribute("data-side"), "left");
      await page.locator("[data-dvc='reject']").click();
      await pet.click();
      const contact = dock.getByRole("dialog", { name: "Contact Dotan" });
      await contact.waitFor();
      assert.equal(await dock.getAttribute("data-edge"), "top");
      assert.equal(await dock.getAttribute("data-side"), "left");
      const name = contact.getByLabel("Name", { exact: true });
      await name.fill("A retained draft");
      const first = await page.evaluate(measure);
      assert.ok(first.inView && !first.overlap && first.gap <= 16 && first.aim <= 15, JSON.stringify(first));
      assert.ok(first.bubble[3] - first.bubble[1] <= 650, "portrait contact has no empty full-height panel");
      const moving = await dragPet(page, 355, 799);
      await contact.waitFor({ state: "hidden" });
      await moving.up();
      assert.equal(await dock.getAttribute("data-side"), "right");
      await pet.click();
      await contact.waitFor();
      assert.equal(await dock.getAttribute("data-side"), "right");
      assert.equal(await dock.getAttribute("data-edge"), "bottom");
      const reopened = await page.evaluate(measure);
      assert.ok(reopened.inView && !reopened.overlap && reopened.gap <= 16 && reopened.aim <= 15, JSON.stringify(reopened));
      assert.equal(await name.inputValue(), "A retained draft");
      await page.screenshot({ path: path.join(OUT, `dot-207-${browserName}-contact.png`), scale: "css" });
    } finally { await browser.close(); }
  }
});

for (const mobile of [false, true]) {
  test(`Mini Dotan toggles the contact card on repeated ${mobile ? "taps" : "clicks"}`, { timeout: 120_000 }, async () => {
    const { browser, page } = await launch({
      width: mobile ? 390 : 1280,
      height: mobile ? 844 : 800,
      mobile,
      reducedMotion: "reduce",
    });
    try {
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      const pet = page.locator("[data-mini-dotan] button[aria-controls='mini-dotan-contact']");
      const card = page.locator("[data-contact-card]");
      const activate = () => mobile ? pet.tap() : pet.click();
      await activate();
      await card.waitFor({ state: "visible" });
      assert.equal(await pet.getAttribute("aria-expanded"), "true");
      await activate();
      await card.waitFor({ state: "hidden" });
      assert.equal(await pet.getAttribute("aria-expanded"), "false");
      await activate();
      await card.waitFor({ state: "visible" });
    } finally {
      await browser.close();
    }
  });
}


test("Mini Dotan settings dots respond to tap without changing the target or the hidden avatar", { timeout: 90000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, mobile: true });
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const gear = page.getByRole("button", { name: "Mini Dotan settings" });
    const dots = gear.locator('span[aria-hidden="true"] > span');
    await gear.waitFor();
    assert.equal(await dots.count(), 3);
    assert.ok((await gear.boundingBox()).width >= 44);
    assert.equal(await gear.getAttribute("aria-expanded"), "false");
    await gear.tap();
    await page.getByRole("button", { name: /Quiet mode/ }).waitFor();
    await page.waitForFunction(() => {
      const middle = document.querySelector('[aria-label="Mini Dotan settings"] span[aria-hidden="true"] > span:nth-child(2)');
      return middle && new DOMMatrixReadOnly(getComputedStyle(middle).transform).f < -3;
    });
    assert.equal(await gear.getAttribute("aria-expanded"), "true");
    await gear.tap();
    assert.equal(await gear.getAttribute("aria-expanded"), "false");
    await gear.tap();
    await page.getByRole("button", { name: "Hide Mini Dotan" }).tap();
    const summon = page.getByRole("button", { name: "Show Mini Dotan" });
    await summon.waitFor();
    assert.equal(await summon.locator('span[aria-hidden="true"] > span').first().isVisible(), false);
  } finally {
    await browser.close();
  }
});
