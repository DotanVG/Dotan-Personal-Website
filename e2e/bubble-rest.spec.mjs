import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { BASE, launch } from "./lib.mjs";

const browserName = process.env.BUBBLE_REST_BROWSER ?? "chromium";
const evidence = process.env.BUBBLE_REST_EVIDENCE;
const out = path.resolve("qa/bubble-rest");
const petSelector = "[data-mini-dotan] button[aria-label='Contact Dotan']";

async function frames(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function settled(page) {
  await frames(page);
  await page.evaluate(async () => {
    for (;;) {
      const animations = [...document.querySelectorAll("[data-mini-dotan], #top")]
        .flatMap((el) => el.getAnimations({ subtree: true }))
        .filter((animation) => animation.playState === "running" && animation.effect.getComputedTiming().iterations !== Infinity);
      if (!animations.length) break;
      await Promise.all(animations.map((animation) => animation.finished.catch(() => {})));
    }
  });
  await frames(page);
}

function measure() {
  const pet = document.querySelector("[data-mini-dotan] button[aria-label='Contact Dotan']").getBoundingClientRect();
  const dialog = document.querySelector("[data-mini-dotan] [role=dialog]");
  const bubble = dialog.getBoundingClientRect();
  const side = dialog.getAttribute("data-tail-side");
  const tail = document.querySelector("[data-mini-dotan] [class*=tail]").getBoundingClientRect();
  const tip = side === "bottom" ? { x: tail.x + tail.width / 2, y: tail.bottom }
    : side === "top" ? { x: tail.x + tail.width / 2, y: tail.top }
      : side === "left" ? { x: tail.left, y: tail.y + tail.height / 2 }
        : { x: tail.right, y: tail.y + tail.height / 2 };
  let delta = Math.atan2(pet.y + pet.height / 2 - tip.y, pet.x + pet.width / 2 - tip.x)
    - { top: -Math.PI / 2, bottom: Math.PI / 2, left: Math.PI, right: 0 }[side];
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  const vp = visualViewport;
  return {
    side, gap: Math.hypot(Math.max(0, bubble.left - pet.right, pet.left - bubble.right), Math.max(0, bubble.top - pet.bottom, pet.top - bubble.bottom)),
    aim: Math.abs(delta) * 180 / Math.PI,
    inView: bubble.left >= vp.offsetLeft + 7.5 && bubble.top >= vp.offsetTop + 7.5
      && bubble.right <= vp.offsetLeft + vp.width - 7.5 && bubble.bottom <= vp.offsetTop + vp.height - 7.5,
    scroll: [scrollX, scrollY], pet: pet.toJSON(), bubble: bubble.toJSON(),
  };
}

for (const [width, height, mobile] of [[390, 844, true], [1280, 800, false], [390, 844, false]]) {
  test(`${browserName}: bubble rests attached at ${width}x${height} ${mobile && browserName === "chromium" ? "touch" : "mouse"}${mobile ? " (mobile viewport)" : ""}`, { timeout: 120000 }, async () => {
    const { browser, page, context } = await launch({ width, height, mobile, consent: "prompt", browserName });
    const failures = [];
    try {
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      await page.locator("[data-dv-consent]").waitFor();
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].filter((image) => image.loading !== "lazy").map((image) => image.decode().catch(() => {})));
      });
      await page.locator("[data-hero-ctas][data-settled]").waitFor();
      await settled(page);
      const scroll = await page.evaluate(() => [scrollX, scrollY]);
      const check = async (where, screenshot = false) => {
        const sample = await page.evaluate(measure);
        console.log(JSON.stringify({ browserName, width, height, mobile, where, ...sample }));
        try {
          assert.ok(sample.gap >= 4 && sample.gap <= 16, `${where}: gap ${sample.gap.toFixed(2)}px`);
          assert.ok(sample.aim <= 15, `${where}: aim ${sample.aim.toFixed(2)}deg`);
          assert.ok(sample.inView, `${where}: outside visualViewport`);
          assert.deepEqual(sample.scroll, scroll, `${where}: scroll changed`);
        } catch (error) { failures.push(error.message); }
        if (evidence && screenshot && (mobile || width === 1280)) {
          mkdirSync(out, { recursive: true });
          await page.screenshot({ path: path.join(out, `${evidence}-${width}x${height}-${where}.png`), scale: "css" });
        }
      };
      await check("load", true);
      const cdp = mobile && browserName === "chromium" ? await context.newCDPSession(page) : null;
      const spots = [[48, 120], [width - 48, 120], [48, height - 48], [width - 48, height - 48]];
      for (let i = 0; i < spots.length; i++) {
        const [x, y] = spots[i];
        const box = await page.locator(petSelector).boundingBox();
        const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const touch = (type, point) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [{ ...point, id: 1, radiusX: 8, radiusY: 8, force: 1 }] : [] });
        if (cdp) await touch("touchStart", from);
        else { await page.mouse.move(from.x, from.y); await page.mouse.down(); }
        for (let step = 1; step <= 12; step++) {
          const point = { x: from.x + (x - from.x) * step / 12, y: from.y + (y - from.y) * step / 12 };
          if (cdp) await touch("touchMove", point);
          else await page.mouse.move(point.x, point.y);
          await frames(page);
        }
        if (cdp) await touch("touchEnd");
        else await page.mouse.up();
        await frames(page);
        await check(`drop-${i + 1}`);
        await settled(page);
        await check(`settled-${i + 1}`, true);
        await page.waitForTimeout(500);
        await check(`stable-${i + 1}`);
      }
      for (const end of ["cancel", "lostpointercapture"]) {
        await page.locator(petSelector).evaluate((el) => el.addEventListener("pointerdown", (event) => { window.__restPointerId = event.pointerId; }, { once: true }));
        const box = await page.locator(petSelector).boundingBox();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        if (cdp) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 100, y: 200, id: 1 }] });
        } else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(100, 200, { steps: 8 });
        }
        await frames(page);
        assert.equal(await page.locator("[data-mini-dotan]").evaluate((el) => el.hasAttribute("data-dragging")), true);
        const pointerId = await page.evaluate(() => window.__restPointerId);
        if (end === "lostpointercapture") {
          await page.locator(petSelector).evaluate((el, id) => el.releasePointerCapture(id), pointerId);
          if (cdp) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 101, y: 201, id: 1 }] });
          else await page.mouse.move(101, 201);
        } else if (cdp) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
        } else {
          await page.locator(petSelector).dispatchEvent("pointercancel", { pointerId });
        }
        await frames(page);
        assert.equal(await page.locator("[data-mini-dotan]").getAttribute("data-dragging"), null, `${end} ended the drag before release`);
        if (cdp) {
          if (end !== "cancel") await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        } else await page.mouse.up();
        await check(`${end}-released`);
        await settled(page);
        await check(end);
        await page.waitForTimeout(500);
        await check(`${end}-stable`);
      }
      await page.setViewportSize({ width: width - 40, height });
      await settled(page);
      await check("resize");
      await page.setViewportSize({ width: 844, height: 390 });
      await settled(page);
      await check("orientation", true);
      assert.deepEqual(failures, [], failures.join("\n"));
    } finally { await browser.close(); }
  });
}
