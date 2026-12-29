import test from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, shot, touchSession } from "./lib.mjs";

const overlaySelector = "[data-rubik-overlay]";
const signature = (page) => page.locator("[data-rubik-face]").evaluateAll(elements =>
  elements.map(element => [element.dataset.rubikFace, element.dataset.rubikPosition, element.dataset.rubikColor]).join("|"));

async function roomCube(page) {
  await page.waitForFunction(() => typeof window.__roomScreenOf === "function");
  const point = await page.evaluate(() => window.__roomScreenOf("cube"));
  assert.ok(point, "the real room cube has a screen coordinate");
  return point;
}

async function visibleTile(page) {
  const point = await page.locator("[data-rubik-face]").evaluateAll(elements => {
    for (const el of elements) {
      const box = el.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      if (box.width < 7 || box.height < 7) continue;
      if (document.elementFromPoint(x, y)?.closest("[data-rubik-face]") === el) return [x, y];
    }
    return null;
  });
  assert.ok(point, "there is a real visible interactive sticker");
  return point;
}

async function openRoom(page) {
  await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]', { timeout: 60000 });
}

test("room cube tap opens an isolated floating cube; mouse orbits and turns it, and Escape preserves state", { timeout: 120000 }, async (t) => {
  const { close, page, logs } = await launch({ width: 1280, height: 800, signal: t.signal, init: () => {
    // Capture the first actual animation before the overlay is opened. The 520 ms
    // fill-none sweep can already be over by the next driver round-trip.
    const animate = Element.prototype.animate;
    window.rubikCloseSweepObserved = false;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (this.matches("[data-rubik-close-shine]") && animation.effect?.getTiming().duration === 520) {
        animation.ready.then(() => {
          if (animation.playState !== "idle") window.rubikCloseSweepObserved = true;
        }, () => {});
      }
      return animation;
    };
  } });
  const started = performance.now();
  const phase = name => console.log("[e2e-timing rubik-desktop] +" + Math.round(performance.now() - started) + "ms " + name);
  try {
    phase("open-room");
    await openRoom(page);
    phase("open-overlay");
    const [x, y] = await roomCube(page);
    await page.mouse.click(x + 2, y, {delay:90});
    const overlay = page.locator(overlaySelector);
    await overlay.waitFor({ state: "visible" });
    assert.equal(await overlay.getAttribute("role"), "dialog");
    assert.equal(await page.locator("[data-room]").getAttribute("data-station"),"overview","default cube click cannot open Computer behind it");
    assert.equal(await overlay.locator("[data-rubik-face]").count(), 54);
    phase("close-sweep");
    const closeSweep = overlay.locator("[data-rubik-close-shine]");
    await closeSweep.waitFor({ state: "attached" });
    await page.waitForFunction(() => window.rubikCloseSweepObserved, undefined, { polling: 50 });
    phase("screenshot");
    await shot(page,"rubik-overlay-desktop");
    phase("orbit");
    const state0 = await signature(page);
    const orbit = overlay.locator("[data-rubik-orbit]");
    const originalOrbit = await orbit.getAttribute("data-rubik-orbit");
    await page.mouse.move(125, 350); await page.mouse.down();
    await page.mouse.move(205, 380, { steps: 5 }); await page.mouse.up();
    assert.notEqual(await orbit.getAttribute("data-rubik-orbit"), originalOrbit);
    assert.equal(await signature(page), state0, "orbit does not modify stickers");
    phase("turn");
    const [tx, ty] = await visibleTile(page);
    const count = await overlay.getAttribute("data-rubik-moves");
    await page.mouse.move(tx, ty); await page.mouse.down();
    await page.mouse.move(tx + 56, ty + 2, { steps: 5 }); await page.mouse.up();
    await page.waitForFunction(old => document.querySelector("[data-rubik-overlay]")?.getAttribute("data-rubik-moves") !== old, count);
    const state1 = await signature(page);
    assert.notEqual(state1, state0, "swiping a real sticker turns a legal layer");
    phase("reopen");
    await page.keyboard.press("Escape");
    await overlay.waitFor({ state: "detached" });
    await page.mouse.click(...await roomCube(page));
    await overlay.waitFor({ state: "visible" });
    assert.equal(await signature(page), state1, "closing and reopening preserves cube state");
    phase("close-button");
    await overlay.getByRole("button", { name: "Close puzzle cube" }).click();
    await overlay.waitFor({ state: "detached" });
    assert.equal(await page.locator('[data-room-reset="shown"]').count(), 1, "mouse Close does not reset the changed room");
    assert.deepEqual(realErrors(logs), []);
  } finally { await close(); }
});

test("portrait touch turns and orbits the cube with reduced motion", { timeout: 120000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const touch = await touchSession(page);
    const [x, y] = await roomCube(page);
    await touch.down(1, x + 2, y); await touch.up(1);
    const overlay = page.locator(overlaySelector);
    await overlay.waitFor({ state: "visible" });
    assert.equal(await page.locator("[data-room]").getAttribute("data-station"),"overview","default cube touch cannot open Computer behind it");
    assert.equal(await overlay.locator("[data-rubik-close-shine]").count(), 0, "reduced motion omits the Close sweep");
    assert.equal(await page.locator("html").evaluate(el => getComputedStyle(el).overscrollBehaviorY), "none");
    await shot(page,"rubik-overlay-portrait");
    const orbit = overlay.locator("[data-rubik-orbit]");
    const original = await orbit.getAttribute("data-rubik-orbit");
    const state0 = await signature(page);
    let mainNavigations = 0;
    page.on("framenavigated", frame => { if (frame === page.mainFrame()) mainNavigations++; });
    await touch.down(2, 25, 28); await touch.move(2, 25, 91); await touch.move(2, 25, 210); await touch.up(2);
    await page.waitForFunction(old => document.querySelector("[data-rubik-orbit]")?.getAttribute("data-rubik-orbit") !== old, original);
    assert.equal(await signature(page), state0, "outside touch is orbit only");
    assert.equal(mainNavigations, 0, "a downward gesture stays with the app");
    const [tx, ty] = await visibleTile(page);
    await touch.down(3, tx, ty); await touch.move(3, tx + 48, ty); await touch.up(3);
    await page.waitForFunction(old => Array.from(document.querySelectorAll("[data-rubik-face]"))
      .map(el => [el.dataset.rubikFace, el.dataset.rubikPosition, el.dataset.rubikColor]).join("|") !== old, state0);
    assert.equal(await overlay.getAttribute("data-rubik-turning"), "false");
    const close = overlay.getByRole("button", { name: "Close puzzle cube" });
    const box = await close.boundingBox();
    assert.ok(box);
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await touch.down(4,cx,cy); await touch.cancel();
    assert.equal(await overlay.isVisible(),true,"cancelled Close touch stays open");
    const reset = page.locator('[data-room-reset="shown"]');
    const rb = await reset.boundingBox();
    assert.ok(rb, "changed cube exposes Reset underneath");
    const left = Math.max(box.x, rb.x), right = Math.min(box.x + box.width, rb.x + rb.width);
    const top = Math.max(box.y, rb.y), bottom = Math.min(box.y + box.height, rb.y + rb.height);
    assert.ok(right > left && bottom > top, "Reset overlaps Close");
    const point = { x: (left + right) / 2, y: (top + bottom) / 2 };
    const state1 = await signature(page);
    // Chromium's native touch drives the release. Inject Safari's delayed,
    // retargeted compatibility click once the overlay is removed.
    await page.evaluate(({ x, y }) => {
      const observer = new MutationObserver(() => {
        if (document.querySelector("[data-rubik-overlay]")) return;
        observer.disconnect();
        const target = document.elementFromPoint(x, y);
        const event = new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 });
        document.documentElement.dataset.rubikResetClick = target?.closest("[data-room-reset]") ? String(!target.dispatchEvent(event)) : "wrong target";
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }, point);
    await touch.down(5, point.x, point.y); await touch.up(5);
    await overlay.waitFor({ state: "detached" });
    assert.equal(await page.locator("html").getAttribute("data-rubik-reset-click"), "true", "the delayed click on Reset was prevented");
    assert.equal(await page.locator("[data-room]").getAttribute("data-station"), "overview");
    await touch.down(6, ...await roomCube(page)); await touch.up(6);
    await overlay.waitFor({ state: "visible" });
    assert.equal(await signature(page), state1, "touch Close preserves the moved cube");
    await overlay.getByRole("button", { name: "Close puzzle cube" }).tap();
    await overlay.waitFor({ state: "detached" });
    await reset.tap();
    await reset.waitFor({ state: "detached" });
    await touch.down(7, ...await roomCube(page)); await touch.up(7);
    await overlay.waitFor({ state: "visible" });
    assert.equal(await signature(page), state0, "a deliberate fresh Reset still works");
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});
test("mobile WebKit: Explore suppresses content callouts and only the cube scene captures touch movement", { timeout: 120000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, browserName: "webkit" });
  try {
    await openRoom(page);
    const [x, y] = await roomCube(page);
    await page.touchscreen.tap(x + 2, y);
    const overlay = page.locator(overlaySelector);
    await overlay.waitFor({ state: "visible" });
    const scene = overlay.locator("[data-rubik-orbit]");
    assert.deepEqual(await scene.evaluate(el => {
      // Playwright drives real WebKit taps, but exposes no trusted WebKit drag.
      // Exercise cancellability here separately from the Chromium native gesture.
      const move = target => !target.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, cancelable: true }));
      return {
        scene: move(el),
        close: move(el.parentElement.querySelector("button")),
        // The Playwright WebKit port does not expose all iOS CSS properties.
        calloutProtected: !CSS.supports("-webkit-touch-callout", "none") || getComputedStyle(el).getPropertyValue("-webkit-touch-callout") === "none",
        select: getComputedStyle(el).userSelect,
        chainProtected: !CSS.supports("overscroll-behavior-y", "none") || getComputedStyle(document.documentElement).overscrollBehaviorY === "none",
      };
    }), { scene: true, close: false, calloutProtected: true, select: "none", chainProtected: true });
    assert.equal(await overlay.getByRole("button", { name: "Close puzzle cube" }).locator("[data-rubik-close-shine]").count(), 1);
    await overlay.getByRole("button", { name: "Close puzzle cube" }).tap();
    await overlay.waitFor({ state: "detached" });
    assert.equal(await page.getByRole("navigation", { name: "Room stations" }).evaluate(el => {
      const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      return !el.dispatchEvent(e);
    }), true);
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    assert.equal(await page.locator("html").evaluate(el =>
      !CSS.supports("overscroll-behavior-y", "none") || getComputedStyle(el).overscrollBehaviorY === "auto"), true);
    assert.notEqual(await page.locator("main").evaluate(el => getComputedStyle(el).userSelect), "none", "Clean preserves normal text selection");
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});
