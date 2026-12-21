import { test } from "node:test";
import assert from "node:assert/strict";
import { launch, realErrors, sleep, touchSession } from "./lib.mjs";
import { room, attr, at, openRoom, dist } from "./room-interact-lib.mjs";

test("wheel enters hovered stations and exits only from the scene, with inertia and zoom safeguards", { timeout: 420000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const atScene = (x, y) => page.mouse.move(x, y);
    const waitStation = (name) => page.waitForSelector('[data-room][data-station="' + name + '"][data-settled="true"]');
    await atScene(22, 325);
    await page.mouse.wheel(0, 110);
    assert.equal(await attr(page, "station"), "overview", "no station under the wheel");
    await atScene(660, 330);
    await page.waitForSelector('[data-room][data-glow="computer"]');
    // Directly inspect cancellation of a ctrl-wheel without zooming the test browser.
    const uncancelled = await page.locator("[data-room-canvas] canvas").evaluate((canvas) =>
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 120, clientX: 660, clientY: 330 })),
    );
    assert.equal(uncancelled, true);
    assert.equal(await attr(page, "station"), "overview");
    // A tiny delta over a station is not a deliberate scroll: it neither enters nor is cancelled.
    const tinyUncancelled = await page.locator("[data-room-canvas] canvas").evaluate((canvas) =>
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 6, clientX: 660, clientY: 330 })),
    );
    assert.equal(tinyUncancelled, true, "a tiny wheel delta is left alone");
    assert.equal(await attr(page, "station"), "overview", "a tiny wheel delta does not enter");
    const canvas = page.locator("[data-room-canvas] canvas");
    const t0 = await page.evaluate(() => performance.now() - 440);
    const timedWheel = (offset, deltaY, deltaX = 0) => canvas.evaluate((element, input) => {
      // Override only the synchronous event's clock, not animation frames or page timers.
      const previous = Object.getOwnPropertyDescriptor(performance, "now");
      Object.defineProperty(performance, "now", { configurable: true, value: () => input.now });
      try {
        return element.dispatchEvent(new WheelEvent("wheel", {
          bubbles: true, cancelable: true, deltaY: input.deltaY, deltaX: input.deltaX, clientX: 660, clientY: 330,
        }));
      } finally {
        if (previous) Object.defineProperty(performance, "now", previous);
        else delete performance.now;
      }
    }, { now: t0 + offset, deltaY, deltaX });
    assert.equal(await timedWheel(0, 110), false, "the initial forward event enters");
    await waitStation("computer");
    // The final reversal is later than 400 ms from entry, but the horizontal
    // event extends the same gesture. CI rendering load must not alter that timing.
    assert.equal(await timedWheel(220, -10, 110), true);
    assert.equal(await timedWheel(440, -110), true, "trailing momentum never exits");
    await waitStation("computer");
    assert.equal(await attr(page, "open"), "true");
    const back = page.getByRole("button", { name: "Back", exact: true });
    const box = await back.boundingBox();
    assert.ok(box && box.height >= 44 && box.width >= 44);
    await sleep(440);

    const areas = [
      ["computer", '[data-room-panel] [role="tabpanel"]'],
      ["arcade", '[data-room-panel] .overflow-y-auto'],
      ["whiteboard", '[data-room-panel] .room-board'],
    ];
    for (const [station, selector] of areas) {
      if (station !== "computer") {
        await page.getByRole("button", { name: new RegExp("^" + station + ":", "i") }).click();
        await waitStation(station);
      }
      const content = page.locator(selector).first();
      // Guarantee overflow even on desktop without changing the picker/board design.
      await content.evaluate((element) => {
        const tall = document.createElement("div");
        tall.setAttribute("aria-hidden", "true");
        tall.style.minHeight = "3600px";
        tall.dataset.wheelFixture = "true"; element.append(tall);
        element.style.display = "block";
        // The artificial overflow and late fonts must not shift the scroll anchor during this test.
        element.style.overflowAnchor = "none";
      });
      await content.evaluate((element) => {
        element.addEventListener("scrollend", () => { element.dataset.wheelFinished = "true"; }, { once: true });
      });
      await content.hover();
      await page.mouse.wheel(0, 140);
      // On a software renderer, wait for the first real gesture to finish before reversing it.
      await page.waitForFunction((s) => {
        const el = document.querySelector(s);
        return el?.dataset.wheelFinished === "true" && el.scrollTop > 0;
      }, selector);
      await page.mouse.wheel(0, -1800);
      await page.waitForFunction((s) => document.querySelector(s)?.scrollTop === 0, selector);
      await page.mouse.wheel(0, -140);
      assert.equal(await attr(page, "station"), station, "the scroll boundary never exits");
      // Return the fixture to React before switching panels.
      await content.evaluate((element) => { element.querySelector("[data-wheel-fixture]")?.remove(); element.style.removeProperty("display"); element.style.removeProperty("overflow-anchor"); delete element.dataset.wheelFinished; });
      if (station === "arcade") {
        await page.getByRole("option", { name: "Count Dawn" }).click();
        const frame = page.frameLocator('[data-room-panel] iframe');
        const stub = frame.getByRole("heading", { name: "game stub" });
        await stub.hover();
        await page.mouse.wheel(0, -150);
        assert.equal(await attr(page, "station"), "arcade", "nested content must not exit");
      }
    }
    await atScene(22, 325);
    await page.mouse.wheel(0, -150);
    await waitStation("overview");
    await sleep(440);
    // Deliver the next wheel location without any pointer-move/hover event.
    await page.locator("[data-room-canvas] canvas").evaluate((canvas) => {
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 150, clientX: 660, clientY: 330 }));
    });
    await waitStation("computer");
    await page.keyboard.press("Escape");
    await waitStation("overview");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("portrait touch pans the room without opening a station", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const t = await touchSession(page);
    const before = (await at(page, "lamp-mid"))[0];
    for (const [id, start, end] of [[1, 75, 275], [2, 275, 75]]) {
      const previous = (await at(page, "lamp-mid"))[0];
      await t.down(id, start, 255);
      for (let i = 1; i <= 6; i++) {
        await t.move(id, Math.round(start + (end - start) * i / 6), 255);
      }
      await t.up(id);
      await page.waitForFunction(({ x, direction }) =>
        (window.__roomScreenOf("lamp-mid")[0] - x) * direction > 10,
      { x: previous, direction: end > start ? 1 : -1 }, { timeout: 6000 });
      assert.equal(await attr(page, "station"), "overview");
    }
    assert.ok(Math.abs((await at(page, "lamp-mid"))[0] - before) < 65, "opposing pans can return toward center");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("two-finger pinch zooms the overview only and leaves the dock and one-finger pan usable", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const t = await touchSession(page);
    const dock = page.locator("[data-room-rail]");
    const initialDock = await dock.boundingBox();
    const cabinet = () => at(page, "wheel-station-arcade");
    const initial = await cabinet();
    const canvas = page.locator("[data-room-canvas]");
    const touchAction = () => canvas.evaluate((el) => getComputedStyle(el).touchAction);
    assert.equal(await touchAction(), "none");

    await t.down(11, 118, 470);
    await t.down(12, 272, 470);
    await t.move(11, 62, 470);
    await t.move(12, 328, 470);
    await page.waitForFunction((x) => window.__roomScreenOf("wheel-station-arcade")[0] < x - 65, initial[0]);
    await t.up(11);
    await t.up(12);
    assert.equal(await attr(page, "station"), "overview", "pinching does not commit a station");
    assert.deepEqual(await dock.boundingBox(), initialDock, "camera zoom does not scale HTML");

    await t.down(13, 62, 470);
    await t.down(14, 328, 470);
    await t.move(13, 162, 470);
    await t.move(14, 228, 470);
    await t.up(13);
    await t.up(14);
    await page.waitForFunction((x) => window.__roomScreenOf("wheel-station-arcade")[0] > x + 40, initial[0]);
    const left = await cabinet();
    await t.down(15, 70, 280);
    await t.move(15, 120, 280);
    await t.move(15, 250, 280);
    await t.up(15);
    await page.waitForFunction((x) => window.__roomScreenOf("wheel-station-arcade")[0] > x + 12, left[0]);

    await page.getByRole("button", { name: /^Whiteboard/ }).tap();
    await page.waitForSelector('[data-room][data-station="whiteboard"][data-settled="true"]');
    assert.equal(await touchAction(), "pinch-zoom", "station canvas allows native pinch; station panels opt into their own gestures");
    const board = await at(page, "wheel-station-whiteboard");
    await t.down(16, 130, 680);
    await t.down(17, 260, 680);
    await t.move(16, 50, 680);
    await t.move(17, 340, 680);
    await t.up(16);
    await t.up(17);
    assert.ok(dist(board, await at(page, "wheel-station-whiteboard")) < 2, "no room zoom while the board is open");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("liquid glass rail is clearer while hovered and transparent again on leave", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const rail = page.locator("[data-room-rail]");
    const glass = rail.locator(".room-glass");
    const backdrop = () => glass.evaluate((el) => getComputedStyle(el).backgroundImage);
    const idle = await backdrop();
    await rail.hover();
    await page.waitForFunction((old) => getComputedStyle(document.querySelector("[data-room-rail] .room-glass")).backgroundImage !== old, idle);
    assert.match(await backdrop(), /0\.94/);
    await page.mouse.move(10, 10);
    assert.equal(await backdrop(), idle);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("liquid glass lens tracks the pointer and compresses without shifting hit targets", { timeout: 240000 }, async () => {
  for (const browserName of ["chromium", "webkit"]) {
    const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, browserName });
    try {
      await openRoom(page);
      const rail = page.locator("[data-room-rail]");
      for (const [width, height] of [[390, 844], [844, 390]]) {
        await page.setViewportSize({ width, height });
        const bounds = await rail.boundingBox();
        const lens = rail.locator(".room-lens");
        const skin = rail.locator(".room-lens-skin");
        const y = bounds.y + bounds.height / 2;
        const first = bounds.x + 1, last = bounds.x + bounds.width - 1;
        await page.mouse.move(first, y);
        await page.mouse.down();
        await page.waitForSelector("[data-room-rail][data-sliding]");
        const activeX = await lens.evaluate((el) => parseFloat(el.style.getPropertyValue("--x")));
        assert.equal(activeX, 0);
        await page.mouse.move(last, y - 8);
        await page.waitForFunction(() => {
          const el = document.querySelector("[data-room-rail] .room-lens-skin");
          const stretch = new DOMMatrix(getComputedStyle(el).transform);
          return stretch.a > 1.02 && stretch.d < 0.99;
        });
        const right = await lens.evaluate((el) => ({
          x: parseFloat(el.style.getPropertyValue("--x")),
          glint: parseFloat(el.style.getPropertyValue("--glint-x")),
        }));
        assert.ok(Math.abs(right.x - bounds.width * 2 / 3) < 1 && right.glint > 15);
        assert.deepEqual(await rail.boundingBox(), bounds, "lens stretch never moves hit targets");
        assert.equal(await attr(page, "station"), "overview", "the preview does not open a station early");
        await page.mouse.up();
        await page.waitForSelector('[data-room][data-station="whiteboard"][data-open="true"][data-settled="true"]');
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
        await page.mouse.move(3, 100);
        await skin.waitFor({ state: "attached" });
      }
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  }
});

test("liquid glass dock is gapless and opens only the released station", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const hint = await page.locator("[data-room-hint]").boundingBox();
    const clean = await page.getByRole("group", { name: "Site mode" }).getByRole("button", { name: /^clean$/i }).boundingBox();
    assert.ok(hint && clean && hint.y >= clean.y + clean.height, "portrait help clears the top buttons");
    const rail = page.locator("[data-room-rail]");
    const segments = rail.getByRole("button");
    const box = await rail.boundingBox();
    const bs = await Promise.all((await segments.all()).map((b) => b.boundingBox()));
    assert.equal(bs.length, 3);
    assert.ok(bs.every((b) => b && b.height >= 44 && b.width >= 44));
    assert.ok(Math.abs(bs[0].x - box.x) < 1 && Math.abs(bs[2].x + bs[2].width - box.x - box.width) < 1);
    assert.ok([0, 1].every((i) => Math.abs(bs[i + 1].x - bs[i].x - bs[i].width) < 1));
    const x = bs.map((b) => Math.round(b.x + b.width / 2));
    const y = Math.round(box.y + box.height / 2);
    const t = await touchSession(page);
    const cabinet = () => at(page, "wheel-station-arcade");
    const glass = rail.locator(".room-glass");
    const idle = await glass.evaluate((el) => getComputedStyle(el).backgroundImage);
    const before = await cabinet();
    await t.down(1, x[0], y);
    await page.waitForSelector("[data-room-rail][data-sliding]");
    assert.match(await glass.evaluate((el) => getComputedStyle(el).backgroundImage), /0\.94/);
    await page.waitForFunction((x) => Math.abs(window.__roomScreenOf("wheel-station-arcade")[0] - x) > 70 && Math.abs(window.__roomScreenOf("wheel-station-arcade")[0] - innerWidth / 2) < 60 && window.__roomLighting("arcade").beam > 0.9, before[0]);
    const left = await cabinet();
    await t.move(1, x[1], y);
    await page.waitForFunction((x) => Math.abs(window.__roomScreenOf("wheel-station-arcade")[0] - x) > 50 && window.__roomLighting("computer").beam > 0.9, left[0]);
    await page.waitForSelector("[data-room-rail][data-sliding]");
    assert.equal(await attr(page, "station"), "overview");
    await t.move(1, x[2], y);
    assert.equal(await attr(page, "station"), "overview");
    await t.up(1);
    await page.waitForSelector('[data-room][data-station="whiteboard"][data-open="true"]');
    const back = page.getByRole("button", { name: "Back", exact: true });
    await back.tap();
    await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
    await t.down(2, x[2], y);
    await t.move(2, x[0], y);
    await t.cancel();
    await page.waitForSelector("[data-room-rail]:not([data-sliding])");
    assert.equal(await glass.evaluate((el) => getComputedStyle(el).backgroundImage), idle);
    assert.equal(await attr(page, "station"), "overview");
    await page.waitForFunction((x) => Math.abs(window.__roomScreenOf("wheel-station-arcade")[0] - x) < 2, before[0]);
    await t.down(3, x[0], y);
    await t.move(3, x[1], y);
    await page.waitForSelector("[data-room-rail][data-sliding]");
    await t.down(4, x[2], y);
    await page.waitForSelector("[data-room-rail]:not([data-sliding])");
    await t.up(3);
    await t.up(4);
    assert.equal(await attr(page, "station"), "overview");
    const seamAfter = Math.ceil(bs[1].x) + 1;
    await page.touchscreen.tap(seamAfter, y);
    await page.waitForSelector('[data-room][data-station="computer"][data-open="true"]');
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("room controls are Liquid Glass UI glass that reads the 3D room behind it", { timeout: 240000 }, async () => {
  for (const browserName of ["chromium", "webkit"]) {
    const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, browserName });
    try {
      await openRoom(page);
      // The glass reads the room's canvas on its own frames, so that canvas keeps its picture.
      assert.equal(await page.evaluate(() => {
        const c = document.querySelector("[data-room-canvas] canvas");
        return (c.getContext("webgl2") ?? c.getContext("webgl"))?.getContextAttributes()?.preserveDrawingBuffer;
      }), true);
      const hosts = ["Overview", "Room sound settings"].map((name) => page.getByRole("button", { name, exact: true }));
      for (const host of hosts) assert.equal(await host.getAttribute("data-glass-host"), "");
      const glass = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
      if (glass) {
        // WebGL2: every control draws as glass, and the CSS stand-in on the rail steps aside.
        await page.waitForFunction(() => ["[data-room-rail] .room-rail-glass", "[data-room-rail] .room-lens-skin", '[aria-label="Room stations"] [aria-pressed]:not(.room-seg)']
          .every((sel) => document.querySelector(sel)?.hasAttribute("data-glass-ready")), null, { timeout: 30000 });
        for (const host of hosts) await host.and(page.locator("[data-glass-ready]")).waitFor({ timeout: 30000 });
        await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-room-rail] > .room-glass")).opacity === "0");
      } else {
        // Without WebGL2 the CSS glass stays.
        assert.notEqual(await page.locator("[data-room-rail] > .room-glass").evaluate((el) => getComputedStyle(el).opacity), "0");
      }
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  }
});

test("a dock slide follows the finger off the rail and is called off only in the top half", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const rail = page.locator("[data-room-rail]");
    assert.equal(await rail.evaluate((el) => getComputedStyle(el).touchAction), "none", "the browser never takes the slide over");
    const box = await rail.boundingBox();
    const x = [0, 1, 2].map((i) => Math.round(box.x + box.width * (i + 0.5) / 3));
    const y = Math.round(box.y + box.height / 2);
    const lower = Math.round(844 * 0.62);
    const upper = Math.round(844 * 0.4);
    // Keep the one-finger slide and subsequent tap in the same native input stream.
    // Mixing CDP touch with the simulated locator tap can drop Back's click.
    const touch = await page.context().newCDPSession(page);
    const send = (type, id, x, y) => touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ id, x, y, radiusX: 8, radiusY: 8, force: 1 }],
    });
    const t = {
      down: (id, x, y) => send("touchStart", id, x, y),
      move: (id, x, y) => send("touchMove", id, x, y),
      up: () => send("touchEnd"),
    };

    // Up and away from the rail, still in the lower half: the slide keeps choosing by x.
    await t.down(1, x[0], y);
    await page.waitForSelector("[data-room-rail][data-sliding]");
    await t.move(1, x[0], Math.round((y + lower) / 2));
    await t.move(1, x[2], lower);
    await page.waitForSelector('[data-room-rail][data-sliding]:not([data-slide-off]) .room-seg[data-hover]:has-text("Whiteboard")');
    await t.up();
    await page.waitForSelector('[data-room][data-station="whiteboard"][data-open="true"][data-settled="true"]');
    const back = page.getByRole("button", { name: "Back", exact: true });
    await back.tap({ trial: true }); // verify the target without dispatching another tap
    const b = await back.boundingBox();
    assert.ok(b, "Back is touchable");
    await t.down(4, Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2));
    await sleep(75); // a short physical tap, not down/up in one simulated frame
    await t.up();
    await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');

    // Into the top half: marked as called off, and a release there opens nothing.
    await t.down(2, x[1], y);
    await t.move(2, x[1], lower);
    await t.move(2, x[2], upper);
    await page.waitForSelector("[data-room-rail][data-sliding][data-slide-off]");
    assert.equal(await rail.locator(".room-seg[data-hover]").count(), 0);
    await t.up();
    await page.waitForSelector("[data-room-rail]:not([data-sliding])");
    await sleep(300);
    assert.equal(await attr(page, "station"), "overview");

    // Back down below the middle before lifting: it counts again.
    await t.down(3, x[2], y);
    await t.move(3, x[2], upper);
    await page.waitForSelector("[data-room-rail][data-slide-off]");
    await t.move(3, x[1], lower);
    await page.waitForSelector("[data-room-rail][data-sliding]:not([data-slide-off])");
    await t.up();
    await page.waitForSelector('[data-room][data-station="computer"][data-open="true"]');
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});
