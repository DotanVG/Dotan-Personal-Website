// Man-cave v2 interactions (STEVE-SPEC): grabbable props, pendant lamps, the reset control,
// station hover glow, and the arcade cabinet mirroring a running game's input.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, shot, sleep, touchSession } from "./lib.mjs";

import { reset, attr, at, openRoom, drag, dist, waitForLiveFrameInput } from "./room-interaction-helpers.mjs";
async function monitorPoint(page) {
  const point = await at(page, "computer-monitor-face");
  assert.ok(point && await page.evaluate(([x, y]) =>
    document.elementFromPoint(x, y) instanceof HTMLCanvasElement, point),
  "the monitor is visible on the interactive scene canvas");
  return point;
}

test("a dragged prop shows the reset control; reset brings it home and hides the control", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    assert.equal(await reset(page).getAttribute("data-room-reset"), "hidden", "no reset control in the initial room");
    const header = page.locator("[data-explore-header] [data-site-header]");
    const slots = header.locator("[data-header-mode], [data-header-utility], [data-header-action]");
    const position = () => slots.evaluateAll((els) => els.map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return [x, y, width, height];
    }));
    const before = await position();
    assert.equal(before.length, 3);
    const home = await at(page, "ball");
    // Prove the live projected monitor has an active hover beam before dragging.
    const monitor = await monitorPoint(page);
    await page.mouse.move(...monitor);
    await page.waitForFunction(() => window.__roomLighting("computer").beam > 0.9);
    await page.mouse.move(home[0], home[1]);
    await page.mouse.down();
    await page.mouse.move(...monitor, { steps: 12 }); // cross into the verified hover zone
    await page.waitForFunction(() => ["arcade", "computer", "whiteboard"].every((id) => window.__roomLighting(id).beam === 0));
    assert.equal(await attr(page, "glow"), "none", "holding a prop does not light stations underneath it");
    await page.mouse.move(home[0] + 220, home[1] - 40, { steps: 8 });
    await page.mouse.up();
    await page.mouse.move(640, 30);
    await page.mouse.move(...await monitorPoint(page));
    await page.waitForFunction(() => window.__roomLighting("computer").beam > 0.9);
    await sleep(2500);
    const moved = await at(page, "ball");
    assert.ok(dist(home, moved) > 40, `the ball moved (${dist(home, moved).toFixed(0)} px)`);
    await page.waitForSelector('[data-room-reset="shown"]', { timeout: 5000 });
    assert.equal(await attr(page, "station"), "overview", "dragging never opens a station");
    assert.equal(await reset(page).locator("[data-room-reset-shine]").count(), 0, "reduced motion skips the shine layer");
    const box = await reset(page).boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, "44 px target");
    const after = await position();
    for (let i = 0; i < before.length; i++) {
      for (let j = 0; j < 4; j++) assert.ok(Math.abs(before[i][j] - after[i][j]) < 1, "Reset does not shift the header slots");
    }
    const [x, y, width, height] = after[2];
    assert.ok(x >= after[1][0] + after[1][2] && x + width <= 1280 && y < 80, "action slot is rightmost in the visible header");
    assert.ok(Math.abs(box.x - x) < 1 && Math.abs(box.y - y) < 1 &&
      Math.abs(box.width - width) < 1 && Math.abs(box.height - height) < 1, "Reset occupies the reserved right-side action slot");
    await page.getByRole("button", { name: "Overview", exact: true }).click();
    await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
    assert.equal(await reset(page).getAttribute("data-room-reset"), "shown", "camera recenter preserves room changes");
    assert.ok(dist(home, await at(page, "ball")) > 40, "once the camera is centered again the ball remains away from home");
    await shot(page, "room-v2-moved");
    await reset(page).click();
    await page.waitForSelector('[data-room-reset="hidden"]', { timeout: 15000 });
    assert.ok(dist(home, await at(page, "ball")) < 3, "the ball is home again");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

for (const { width, height, mobile } of [
  { width: 1280, height: 800, mobile: false },
  { width: 390, height: 844, mobile: true },
  { width: 844, height: 390, mobile: true },
]) {
  test(`grounded ball follows a downward ${mobile ? "touch" : "mouse"} drag at ${width}x${height}`, { timeout: 180000 }, async () => {
    const { browser, page } = await launch({ width, height, mobile, reducedMotion: "reduce" });
    try {
      await openRoom(page);
      const [x, y] = await at(page, "ball");
      const touch = mobile ? await touchSession(page) : null;
      if (touch) await touch.down(1, x, y);
      else {
        await page.mouse.move(x, y);
        await page.mouse.down();
      }
      const offset = height < 500 ? 45 : 70;
      const move = (dy) => touch ? touch.move(1, x, y + dy) : page.mouse.move(x, y + dy);
      for (let i = 1; i <= 8; i++) {
        await move(offset * i / 8);
        await sleep(35);
      }
      // The old camera-plane clamp barely moved the ball towards the viewer.
      await page.waitForFunction(([start, delta]) => window.__roomScreenOf("ball")[1] > start + delta, [y, offset * 0.48], { timeout: 10000 });
      assert.equal(await attr(page, "station"), "overview");
      for (let i = 7; i >= -5; i--) {
        await move(offset * i / 8);
        await sleep(35);
      }
      await page.waitForFunction((start) => window.__roomScreenOf("ball")[1] < start - 15, y, { timeout: 10000 });
      if (touch) await touch.up(1);
      else await page.mouse.up();
      await reset(page).click();
      await page.waitForFunction(([hx, hy]) => {
        const [bx, by] = window.__roomScreenOf("ball");
        return Math.hypot(bx - hx, by - hy) < 2;
      }, [x, y], { timeout: 10000 });
    } finally {
      await browser.close();
    }
  });
}


for (const { width, height, mobile } of [
  { width: 1280, height: 800, mobile: false },
  { width: 390, height: 844, mobile: true },
]) {
  test(`tabletop controller follows a downward ${mobile ? "touch" : "mouse"} drag`, { timeout: 180000 }, async () => {
    const { browser, page } = await launch({ width, height, mobile, reducedMotion: "reduce" });
    try {
      await openRoom(page);
      const [x, y] = await at(page, "controller");
      const touch = mobile ? await touchSession(page) : null;
      if (touch) await touch.down(1, x, y);
      else {
        await page.mouse.move(x, y);
        await page.mouse.down();
      }
      const offset = mobile ? 44 : 62;
      for (let i = 1; i <= 8; i++) {
        const nextY = y + offset * i / 8;
        if (touch) await touch.move(1, x, nextY);
        else await page.mouse.move(x, nextY);
        await sleep(35);
      }
      await page.waitForFunction(([start, delta]) =>
        window.__roomScreenOf("controller")[1] > start + delta, [y, offset * .5], { timeout: 10000 });
      assert.equal(await attr(page, "station"), "overview");
      if (touch) await touch.up(1);
      else await page.mouse.up();
      await reset(page).click();
      await page.waitForFunction(([hx, hy]) => {
        const [bx, by] = window.__roomScreenOf("controller");
        return Math.hypot(bx - hx, by - hy) < 2;
      }, [x, y], { timeout: 10000 });
    } finally {
      await browser.close();
    }
  });
}

test("Reset shines after a real drag and stops when reset", { timeout: 120000 }, async () => {
  const { browser, page } = await launch({ width: 1280, height: 800, reducedMotion: "no-preference" });
  try {
    await openRoom(page);
    await page.evaluate(() => {
      const animate = HTMLElement.prototype.animate;
      HTMLElement.prototype.animate = function (...args) {
        if (this.matches("[data-room-reset-shine]")) {
          this.dataset.sweeps = String(Number(this.dataset.sweeps || 0) + 1);
        }
        return animate.apply(this, args);
      };
    });
    assert.equal(await reset(page).getAttribute("data-room-reset"), "hidden");
    assert.equal(await page.locator("[data-room-reset-shine]").count(), 0);
    await drag(page, await at(page, "ball"), [180, -45]);
    await page.waitForSelector('[data-room-reset="shown"]');
    // Software-rendered CI can delay delivering the animation observation.
    await page.waitForSelector("[data-room-reset-shine][data-sweeps]", { state: "attached", timeout: 15000 });
    await reset(page).click();
    await page.waitForSelector('[data-room-reset="hidden"]');
    await page.locator("[data-room-reset-shine]").waitFor({ state: "detached" });
  } finally {
    await browser.close();
  }
});

test("a click on a prop is a small hop: no station opens, nothing counts as changed", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const mug = await at(page, "mug");
    await page.mouse.click(mug[0], mug[1]);
    await sleep(1500);
    assert.equal(await attr(page, "station"), "overview");
    assert.equal(await reset(page).getAttribute("data-room-reset"), "hidden");
    assert.ok(dist(mug, await at(page, "mug")) < 3, "the mug lands where it was");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("lamps: a swing never tears; a strong held pull does, and reset hangs the lamp back", { timeout: 240000 }, async () => {
  // Reduced motion keeps the camera still (no drift or parallax), so screen positions compare.
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const home = await at(page, "lamp-mid");
    // Swing it sideways and let go.
    await drag(page, [home[0], home[1] + 8], [70, 0], { steps: 10 });
    await sleep(2000);
    assert.ok((await at(page, "lamp-mid"))[1] < home[1] + 40, "still hanging after a swing");
    // A slow, deliberate pull well past the cable's reach, held.
    await sleep(1500);
    const now = await at(page, "lamp-mid");
    // Held well past 0.3 s: software-GL CI runners simulate fewer seconds per wall-clock second.
    await drag(page, [now[0], now[1] + 8], [0, 260], { steps: 20, hold: 2500 });
    await sleep(2500);
    const fallen = await at(page, "lamp-mid");
    assert.ok(fallen[1] > 450, `the lamp fell to the floor (y=${fallen[1].toFixed(0)})`);
    await page.waitForSelector('[data-room-reset="shown"]', { timeout: 5000 });
    await shot(page, "room-v2-lamp-down");
    await page.mouse.move(...await monitorPoint(page)); // computer, whose middle lamp is down
    await page.waitForFunction(() => {
      const light = window.__roomLighting("computer");
      return light?.rim === true && light.scale === 1.7 && light.exposure > 1;
    });
    await reset(page).click();
    await page.waitForSelector('[data-room-reset="hidden"]', { timeout: 6000 });
    // The cable lowers from the canopy and settles (slower on software GL).
    await page.waitForFunction(([x, y]) => {
      const p = window.__roomScreenOf("lamp-mid");
      return Math.hypot(p[0] - x, p[1] - y) < 25;
    }, home, { timeout: 15000 });
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

function installBallDragObservation() {
  const snapshot = () => ({
    ball: window.__roomScreenOf?.("ball") ?? null,
    lamp: window.__roomScreenOf?.("lamp-left") ?? null,
    dragging: document.querySelector("[data-room]")?.hasAttribute("data-room-dragging") ?? false,
  });
  const initial = snapshot();
  const samples = [];
  const types = ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"];
  const observe = (event) => {
    if (samples.length >= 24) return;
    samples.push({ type: event.type, pointerId: event.pointerId,
      x: event.clientX, y: event.clientY, buttons: event.buttons,
      target: event.target?.tagName ?? null, t: Math.round(performance.now()), ...snapshot() });
  };
  for (const type of types) window.addEventListener(type, observe, { capture: true, passive: true });
  window.__e2eBallDragObservation = { snapshot, initial, samples };
}

async function reportBallDragTimeout(page, original, expectedX) {
  if (original?.name !== "TimeoutError") return;
  let timer;
  try {
    const report = await Promise.race([
      page.evaluate(() => {
        const probe = window.__e2eBallDragObservation;
        return probe ? { initial: probe.initial, samples: probe.samples, final: probe.snapshot() } : null;
      }),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), 750); }),
    ]);
    console.error("[lamp-ball-diagnostic]", JSON.stringify({ expectedX, report }));
  } catch {
    // Diagnostics must not mask the original timeout.
  } finally { clearTimeout(timer); }
}


for (const mobile of [false, true]) {
  test(`basketball pickup accepts a near miss with ${mobile ? "touch" : "mouse"}`, { timeout: 120000 }, async () => {
    const { browser, page } = await launch({ width: mobile ? 390 : 1280, height: mobile ? 844 : 800, mobile, reducedMotion: "reduce" });
    try {
      await openRoom(page);
      const [x, y] = await at(page, "ball");
      const canvas = page.locator("[data-room-canvas] canvas");
      const cursor = () => canvas.evaluate((el) => el.style.cursor);
      await page.mouse.move(x, y);
      await page.waitForFunction(() => document.querySelector("[data-room-canvas] canvas").style.cursor === "grab");
      // Spot the edge of the actual mesh by its hover target, not a hard-coded resolution.
      let missY = y;
      for (let offset = 2; offset <= 60; offset += 2) {
        await page.mouse.move(x, y - offset);
        if (await cursor() === "") { missY = y - offset - (mobile ? 6 : 1); break; }
      }
      assert.ok(missY < y);
      await page.mouse.move(x, missY);
      assert.equal(await cursor(), "", "press starts beyond the ordinary hit target");
      const touch = mobile ? await touchSession(page) : null;
      if (touch) await touch.down(1, x, missY);
      else await page.mouse.down();
      try {
        for (let i = 1; i <= 6; i++) {
          if (touch) await touch.move(1, x + 8 * i, missY - 4 * i);
          else await page.mouse.move(x + 8 * i, missY - 4 * i);
          await sleep(35);
        }
        await page.waitForSelector('[data-room][data-room-dragging="true"]', { timeout: 6000 });
        await page.waitForFunction((originX) => window.__roomScreenOf("ball")?.[0] > originX + 20, x, { timeout: 6000 });
      } finally {
        if (touch) await touch.up(1);
        else await page.mouse.up();
      }
      assert.equal(await attr(page, "station"), "overview");
    } finally { await browser.close(); }
  });
}
test("a shattered lamp can be moved without blocking the basketball or breaking Reset", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const id = "lamp-left";
    const hanging = await at(page, id);
    const ball = await at(page, "ball");
    await drag(page, [hanging[0], hanging[1] + 8], [0, 265], { steps: 12, hold: 2700 });
    await page.waitForFunction(([lamp, y]) => window.__roomScreenOf(lamp)?.[1] > y + 170, [id, hanging[1]]);
    let stillSince;
    let previous;
    const stationary = async () => {
      const current = await at(page, id);
      const now = Date.now();
      stillSince = previous && dist(current, previous) < 1 ? stillSince ?? now : undefined;
      previous = current;
      return stillSince !== undefined && now - stillSince > 250;
    };
    const deadline = Date.now() + 8000;
    while (!(await stationary()) && Date.now() < deadline) await sleep(80);
    assert.ok(stillSince !== undefined, "the broken lamp settled before the next grab");
    const broken = await at(page, id);
    // Keep the real foreground hit target, but move it away from the ball before aiming at the ball.
    const away = broken[0] <= ball[0] ? -1 : 1;
    await drag(page, broken, [110 * away, 20], { steps: 12, hold: 900 });
    await page.waitForFunction(([lamp, startX, direction]) => {
      const lampX = window.__roomScreenOf(lamp)?.[0];
      const ballX = window.__roomScreenOf("ball")?.[0];
      return Number.isFinite(lampX) && Number.isFinite(ballX) &&
        (lampX - startX) * direction > 55 && (lampX - ballX) * direction > 55;
    }, [id, broken[0], away]);
    const aim = await at(page, "ball");
    assert.ok(dist(ball, aim) < 3, "dragging the lamp does not move the ball");
    assert.equal(await page.locator('[data-room][data-room-disco="true"]').count(), 0);
    // The grabbed prop follows its target during rendered physics frames.
    // Keep the pointer down until this move is visible, then verify it also after release.
    try { await page.evaluate(installBallDragObservation); } catch { /* optional observer */ }
    await page.mouse.move(...aim);
    await page.mouse.down();
    try {
      for (let i = 1; i <= 8; i++) {
        await page.mouse.move(aim[0] + (90 * i) / 8, aim[1] + (45 * i) / 8);
        await sleep(30);
      }
      try {
        await page.waitForFunction((x) => window.__roomScreenOf("ball")?.[0] > x + 30, aim[0], { timeout: 15000 });
      } catch (error) {
        await reportBallDragTimeout(page, error, aim[0] + 30);
        throw error;
      }
    } finally { await page.mouse.up(); }
    await page.waitForFunction((x) => window.__roomScreenOf("ball")?.[0] > x + 30, aim[0]);
    assert.equal(await attr(page, "station"), "overview");
    await reset(page).click();
    await page.waitForSelector('[data-room-reset="hidden"]', { timeout: 15000 });
    assert.ok(dist(hanging, await at(page, id)) < 3, "Reset hangs the lamp again");
    assert.ok(dist(ball, await at(page, "ball")) < 3, "Reset returns the basketball");
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});

test("station spotlight narrows and brightens on hover or focus, then restores", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800 });
  try {
    await openRoom(page);
    assert.equal(await attr(page, "glow"), "none");
    await page.mouse.move(...await monitorPoint(page)); // the monitor
    await page.waitForSelector('[data-room][data-glow="computer"]');
    await page.waitForFunction(() => {
      const light = window.__roomLighting("computer");
      const rest = window.__roomLighting("arcade");
      return light?.scale < 0.87 && light.opacity > 0.53 && light.exposure < 0.46 && light.beam > 0.9 && light.rim === true && rest?.beam === 0 && rest.opacity < 0.07;
    });
    await page.mouse.move(640, 30); // empty ceiling
    await page.waitForSelector('[data-room][data-glow="none"]');
    await page.waitForFunction(() => {
      const light = window.__roomLighting("computer");
      return light?.scale === 1.7 && light.opacity === 0.16 && light.exposure > 1 && light.beam === 0 && !light.rim;
    });
    await page.keyboard.press("ArrowRight"); // focus (and the camera) move to the Arcade button
    await page.waitForSelector('[data-room][data-glow="arcade"]');
    await page.waitForFunction(() => window.__roomLighting("arcade")?.scale < 0.87);
    await page.keyboard.press("ArrowRight"); // hand off directly from Arcade to Computer
    await page.waitForFunction(() => window.__roomLighting("computer")?.scale < 0.87 && window.__roomLighting("arcade")?.scale === 1.7);
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => window.__roomLighting("arcade")?.scale < 0.87);
    await page.keyboard.press("Enter");
    await page.locator('[data-room-panel="arcade"]').waitFor();
    assert.equal(await attr(page, "glow"), "none", "the open station does not glow");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

// This journey crosses all three WebGL stations and a nested iframe. Software-GL CI can take over four minutes; keep the individual action deadlines.
test("wheel enters hovered stations and exits only from the scene, with inertia and zoom safeguards", { timeout: 420000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const atScene = (x, y) => page.mouse.move(x, y);
    const waitStation = (name) => page.waitForSelector('[data-room][data-station="' + name + '"][data-settled="true"]');
    await atScene(22, 325);
    const cabinetX = await page.evaluate(() => window.__roomScreenOf("wheel-station-arcade")[0]);
    await page.mouse.wheel(0, -240);
    await page.waitForFunction(x => window.__roomScreenOf("wheel-station-arcade")[0] < x - 30, cabinetX);
    assert.equal(await attr(page, "station"), "overview", "a plain wheel zooms on empty room space");
    await page.mouse.wheel(0, 240);
    await page.waitForFunction(x => Math.abs(window.__roomScreenOf("wheel-station-arcade")[0] - x) < 2, cabinetX);
    await sleep(220);
    const [monitorX, monitorY] = await monitorPoint(page);
    await atScene(monitorX, monitorY);
    await page.waitForSelector('[data-room][data-glow="computer"]');
    // Directly inspect cancellation of a ctrl-wheel without zooming the test browser.
    const uncancelled = await page.locator("[data-room-canvas] canvas").evaluate((canvas, [x, y]) =>
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 120, clientX: x, clientY: y })),
      [monitorX, monitorY],
    );
    assert.equal(uncancelled, true);
    assert.equal(await attr(page, "station"), "overview");
    // A tiny delta over a station is not a deliberate scroll: it neither enters nor is cancelled.
    const tinyUncancelled = await page.locator("[data-room-canvas] canvas").evaluate((canvas, [x, y]) =>
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -6, clientX: x, clientY: y })),
      [monitorX, monitorY],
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
          bubbles: true, cancelable: true, deltaY: input.deltaY, deltaX: input.deltaX, clientX: input.monitorX, clientY: input.monitorY,
        }));
      } finally {
        if (previous) Object.defineProperty(performance, "now", previous);
        else delete performance.now;
      }
    }, { now: t0 + offset, deltaY, deltaX, monitorX, monitorY });
    assert.equal(await timedWheel(0, -110), false, "the initial forward event enters");
    await waitStation("computer");
    // The final reversal is later than 400 ms from entry, but the horizontal
    // event extends the same gesture. CI rendering load must not alter that timing.
    assert.equal(await timedWheel(220, 10, 110), true);
    assert.equal(await timedWheel(440, 110), true, "trailing momentum never exits");
    await waitStation("computer");
    assert.equal(await attr(page, "open"), "true");
    const back = page.getByRole("button", { name: "Back", exact: true });
    const box = await back.boundingBox();
    assert.ok(box && box.height >= 44 && box.width >= 44);
    await sleep(440);

    const areas = [
      ["computer", '[data-room-panel] [role="tabpanel"]'],
      ["arcade", '[data-room-panel] .overflow-y-auto'],
    ];
    for (const [station, selector] of areas) {
      if (station !== "computer") {
        await page.getByRole("button", { name: new RegExp("^" + station + ":", "i") }).click();
        await waitStation(station);
      }
      const content = page.locator(selector).first();
      // Guarantee overflow even on desktop without changing the picker design.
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
      await page.mouse.wheel(0, 140);
      assert.equal(await attr(page, "station"), station, "the scroll boundary never exits");
      // Return the fixture to React before switching panels.
      await content.evaluate((element) => { element.querySelector("[data-wheel-fixture]")?.remove(); element.style.removeProperty("display"); element.style.removeProperty("overflow-anchor"); delete element.dataset.wheelFinished; });
      if (station === "arcade") {
        await page.getByRole("option", { name: "Count Dawn" }).click();
        const frame = page.frameLocator('[data-room-panel] iframe');
        const stub = frame.getByRole("heading", { name: "game stub" });
        await stub.hover();
        await page.mouse.wheel(0, 150);
        assert.equal(await attr(page, "station"), "arcade", "nested content must not exit");
      }
    }
    await page.getByRole("button", { name: /^Whiteboard:/ }).click();
    await waitStation("whiteboard");
    const board = page.getByLabel("Career timeline", { exact: true });
    await board.hover();
    await page.mouse.wheel(0, 140);
    // A deliberate wheel flips the board; assert against the new face, not the old label.
    await page.locator('[data-whiteboard-face="blank"][data-whiteboard-moving="false"]').waitFor();
    const reverse = page.getByLabel("Free drawing board", { exact: true });
    assert.equal(await reverse.evaluate((node) => node.scrollTop), 0, "the physical board flips instead of scrolling");
    assert.equal(await attr(page, "station"), "whiteboard", "wheel on the board does not exit the station");
    await atScene(22, 325);
    await page.mouse.wheel(0, 150);
    await waitStation("overview");
    await sleep(440);
    // Deliver the next wheel location without any pointer-move/hover event.
    await page.locator("[data-room-canvas] canvas").evaluate((canvas, [x, y]) => {
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -150, clientX: x, clientY: y }));
    }, await monitorPoint(page));
    await waitStation("computer");
    await page.keyboard.press("Escape");
    await waitStation("overview");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("touch focus spotlights the station under reduced motion", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 844, height: 390, touch: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Arcade/ }).tap();
    await page.waitForFunction(() => {
      const light = window.__roomLighting("arcade");
      return light?.scale < 0.87 && light.rim === true;
    });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.__roomLighting("arcade")?.scale === 1.7);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("arcade: the picker and the running game move the cabinet's stick and buttons", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800 });
  try {
    await openRoom(page);
    const arcade = () => page.evaluate(() => window.__roomArcade());
    await page.getByRole("button", { name: /^Arcade/ }).click();
    const panel = page.locator('[data-room-panel="arcade"]');
    await panel.waitFor();
    await page.keyboard.down("ArrowDown");
    assert.equal((await arcade()).y, -1, "arrow down in the picker pulls the stick back");
    await page.keyboard.up("ArrowDown");
    assert.equal((await arcade()).y, 0);
    await panel.getByRole("option", { name: /Dotkemon/ }).click();
    const frame = page.frameLocator('iframe[title^="Dotkemon"]');
    // Key events inside the game's page (dispatched there, so the check never depends on
    // which window the test harness has focused).
    const keys = (down, ...codes) =>
      frame.locator("body").evaluate((_, [d, cs]) => cs.forEach((code) => dispatchEvent(new KeyboardEvent(d ? "keydown" : "keyup", { code, bubbles: true }))), [down, codes]);
    await frame.locator("h1").waitFor();
    await keys(true, "KeyD", "Space");
    await page.waitForFunction(() => window.__roomArcade().x > 0.9 && (window.__roomArcade().buttons & 1) === 1, null, { timeout: 10000 });
    await sleep(400);
    await shot(page, "room-v2-arcade-input");
    await keys(false, "KeyD", "Space");
    await page.waitForFunction(() => window.__roomArcade().buttons === 0 && window.__roomArcade().x === 0);
    await keys(true, "KeyP"); // not a game key: never reported
    await sleep(200);
    assert.deepEqual(await arcade(), { x: 0, y: 0, buttons: 0 });
    // Messages from anything but the game's own frame are ignored.
    await page.evaluate(() => window.postMessage({ type: "dv-arcade", v: 1, kind: "key", code: "ArrowUp", down: true }, "*"));
    await sleep(200);
    assert.notEqual((await arcade()).y, 1, "the page itself cannot drive the cabinet");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});


test("touch arcade cabinet: joystick highlights games and each physical button can launch", { timeout: 240000 }, async () => {
  for (const [width, height, action] of [[390, 844, 4], [844, 390, 1]]) {
    const { browser, page, logs } = await launch({ width, height, mobile: true, reducedMotion: "reduce" });
    try {
      await openRoom(page);
      const touch = await touchSession(page);
      await page.getByRole("button", { name: /^Arcade/ }).tap();
      const panel = page.locator('[data-room-panel="arcade"]');
      const selected = panel.locator('[data-cabinet-selected="true"]');
      const tiles = panel.locator("ul button");
      const joystick = panel.locator("[data-cabinet-joystick]");
      // Sample coordinates only after the control is stable and receives events.
      // Trial performs actionability checks only; the native touch gesture below is unchanged.
      await joystick.click({ trial: true });
      const initial = (await selected.textContent()).trim();
      const next = (await tiles.nth(1).textContent()).trim();
      const down = (await tiles.nth(3).textContent()).trim();
      assert.equal(initial, (await tiles.nth(0).textContent()).trim());
      const js = await joystick.boundingBox();
      const x = js.x + js.width / 2;
      const y = js.y + js.height / 2;
      await touch.down(1, x, y);
      await touch.move(1, x + 26, y);
      await page.waitForFunction(() => window.__roomArcade().x === 1);
      assert.equal((await selected.textContent()).trim(), next);
      // Continuing in the same direction only changes the highlight once.
      await touch.move(1, x + 35, y);
      assert.equal((await selected.textContent()).trim(), next);
      await touch.move(1, x, y);
      await page.waitForFunction(() => window.__roomArcade().x === 0);
      await touch.move(1, x, y + 28);
      await page.waitForFunction(() => window.__roomArcade().y === -1);
      assert.equal((await selected.textContent()).trim(), down);
      await touch.up(1);
      await page.waitForFunction(() => window.__roomArcade().y === 0);
      assert.equal(await panel.locator("iframe").count(), 0, "moving the joystick alone doesn't launch");
      const button = panel.locator(`[data-cabinet-button="${action}"]`);
      await button.click({ trial: true });
      const b = await button.boundingBox();
      await touch.down(2, b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForFunction((i) => window.__roomArcade().buttons === (1 << (i - 1)), action);
      await touch.up(2);
      await panel.locator("[data-game]").waitFor();
      assert.equal(await panel.locator("[data-game]").getAttribute("data-game"), down);
      // Don't switch to a second simulated input stream after the native
      // joystick/buttons: Chromium can drop the resulting Close click.
      async function tapWithCabinetTouch(target, id) {
        await target.tap({ trial: true });
        const box = await target.boundingBox();
        assert.ok(box, "native touch target has a box");
        await touch.down(id, Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2));
        await sleep(75);
        await touch.up(id);
      }
      const close = panel.getByRole("button", { name: "Close game and go back to the game list" });
      await tapWithCabinetTouch(close, 3);
      await tapWithCabinetTouch(tiles.first(), 4);
      await panel.locator("[data-game]").waitFor();
      assert.equal(await panel.locator("[data-game]").getAttribute("data-game"), initial, "direct touch on game tiles still works");
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  }
});

test("touch at 844x390: a tap on a prop is only a reaction, a drag moves it; reset sits clear of the dock", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 844, height: 390, mobile: true });
  try {
    await openRoom(page);
    const t = await touchSession(page);
    const ball = await at(page, "ball");
    await t.down(1, ball[0], ball[1]);
    await sleep(80);
    await t.up(1);
    await sleep(1200);
    assert.equal(await reset(page).getAttribute("data-room-reset"), "hidden", "a tap moves nothing");
    assert.equal(await attr(page, "station"), "overview");
    await t.down(1, ball[0], ball[1]);
    for (let i = 1; i <= 10; i++) {
      await t.move(1, ball[0] + i * 14, ball[1] - i * 3);
      await sleep(30);
    }
    await t.up(1);
    await page.waitForSelector('[data-room-reset="shown"]', { timeout: 6000 });
    const box = await reset(page).boundingBox();
    assert.ok(box.x + box.width <= 844 && box.y >= 0 && box.y + box.height < 390 - 60, "inside the top-right, above the dock");
    await shot(page, "room-v2-touch");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

const LAMP_IDS = ["lamp-left", "lamp-mid", "lamp-right"];
/** Check a stable rendered viewport after rotation, not a mix of resize frames. */
async function lampsFramed(page, width, height, edge) {
  const args = [width, height, edge, LAMP_IDS];
  await page.waitForFunction(async ([w, h, e, ids]) => {
    const sample = () => {
      const canvas = document.querySelector("[data-room-canvas] canvas")?.getBoundingClientRect();
      if (innerWidth !== w || innerHeight !== h || !canvas ||
          Math.abs(canvas.width - w) > 1 || Math.abs(canvas.height - h) > 1) return null;
      const points = ids.map((id) => window.__roomScreenOf(id));
      return points.every((p) => p && p[0] >= e && p[0] <= w - e &&
        p[1] >= 0 && p[1] <= h - (h < 500 ? 60 : 84)) ? points : null;
    };
    const first = sample();
    if (!first) return false;
    // The DOM, camera, and lamp layout can update on different frames.
    for (let frame = 0; frame < 3; frame++) {
      await new Promise(requestAnimationFrame);
      const next = sample();
      if (!next || next.some(([x, y], i) => Math.hypot(x - first[i][0], y - first[i][1]) > 1)) return false;
    }
    return true;
  }, args, { timeout: 15000 }).catch(async (error) => {
    const snapshot = await page.evaluate((ids) => ({
      viewport: [innerWidth, innerHeight],
      lamps: Object.fromEntries(ids.map((id) => [id, window.__roomScreenOf(id)])),
    }), LAMP_IDS);
    throw new Error(`Lamps did not settle within ${edge}px edge bounds at ${width}x${height}: ${JSON.stringify(snapshot)}`, { cause: error });
  });
}


test("portrait 390x844: panning reaches the left lamp without moving its ceiling anchor on rotation", { timeout: 240000 }, async () => {
  // Reduced motion: no camera drift, so screen positions are exact.
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const anchors = () => page.evaluate(() => ["arcade", "computer", "whiteboard"].map((id) => {
      const { anchor, fixture } = window.__roomLighting(id);
      return [anchor, fixture];
    }));
    const world = await anchors();
    await page.setViewportSize({ width: 844, height: 390 });
    await lampsFramed(page, 844, 390, 44);
    assert.deepEqual(await anchors(), world, "landscape never moves the ceiling canopy or fixture away from its station");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => innerWidth === 390 && innerHeight === 844 && window.__roomScreenOf("lamp-left")[0] < 0);
    assert.deepEqual(await anchors(), world);
    const t = await touchSession(page);
    await t.down(41, 62, 285);
    for (let i = 1; i <= 7; i++) await t.move(41, 62 + i * 42, 285);
    await t.up(41);
    await page.waitForFunction(() => {
      const [x, y] = window.__roomScreenOf("lamp-left");
      return x > 44 && x < innerWidth - 85 && y > 62 && y < 350;
    });
    assert.equal(await reset(page).getAttribute("data-room-reset"), "hidden", "rotating is not a change to the room");

    // The left lamp answers a touch drag: it follows the finger while held.
    const home = await at(page, "lamp-left");
    const pointerEvents = [];
    await page.exposeBinding("recordLampPointer", (_, event) => pointerEvents.push(event));
    await page.evaluate(() => {
      for (const type of ["pointerdown", "pointermove", "pointercancel"]) {
        window.addEventListener(type, (event) => {
          void window.recordLampPointer([type, event.clientX, event.clientY, event.target instanceof HTMLCanvasElement]);
        }, { capture: true });
      }
    });
    // CDP acknowledges input before the renderer has processed a frame. Keep the
    // same gesture but let the post-rotation event and physics queues advance.
    const rendered = () => page.evaluate(() => new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await t.down(1, home[0], home[1] + 8);
    try {
      await rendered();
      for (let i = 1; i <= 8; i++) {
        await t.move(1, home[0] + i * 8, home[1] + 8);
        await rendered();
      }
      await page.waitForFunction((x) => window.__roomScreenOf("lamp-left")[0] > x + 20, home[0], { timeout: 10000 });
    } catch (error) {
      throw new Error("Left lamp did not follow the touch: " + JSON.stringify({
        home, current: await at(page, "lamp-left"), pointerEvents,
      }), { cause: error });
    } finally {
      await t.up(1);
    }
    await shot(page, "room-v2-portrait-lamp");
    assert.equal(await attr(page, "station"), "overview", "dragging a lamp never opens a station");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

// Use the real panel, not persisted local storage: a trip must not recreate the desk DOM.
test("desk tab and scroll survive a trip; an unbridged arcade game unloads on Back", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    // Deliberately plain HTML: the generic game fixture can gain bridge support later.
    await page.route("https://count-dawn.vercel.app/**", (route) => route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Plain Count Dawn fixture</title>",
    }));
    const desk = page.getByRole("button", { name: /^Computer:/ });
    const arcade = page.getByRole("button", { name: /^Arcade:/ });
    const back = page.getByRole("button", { name: "Back", exact: true });
    await desk.click();
    const projects = page.getByRole("tab", { name: "Projects", exact: true });
    await projects.click();
    const contents = page.getByRole("tabpanel", { name: "Projects", exact: true });
    await contents.hover();
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => document.getElementById("desk-panel-projects")?.scrollTop > 0);
    const scrollTop = await contents.evaluate((node) => node.scrollTop);
    await back.click();
    await page.getByRole("button", { name: "Overview", exact: true }).waitFor();
    const preview = page.locator("[data-desk-presentation=preview][data-desk-position=preview]");
    await preview.waitFor({ state: "visible" });
    assert.equal(await preview.locator("#desk-tab-projects").getAttribute("aria-selected"), "true");
    assert.equal(await preview.locator("#desk-panel-projects").evaluate((node) => node.scrollTop), scrollTop);
    assert.equal(await page.getByRole("tab", { name: "Projects", exact: true }).count(), 0, "preview is not an interactive browser");
    await desk.click();
    await contents.waitFor();
    assert.equal(await projects.getAttribute("aria-selected"), "true");
    assert.equal(await contents.evaluate((node) => node.scrollTop), scrollTop);
    await back.click();
    await arcade.click();
    await page.getByRole("option", { name: "Count Dawn", exact: true }).click();
    const game = page.locator('[data-room-panel="arcade"] iframe');
    await game.waitFor();
    await back.click();
    await game.waitFor({ state: "detached" });
    assert.equal(await page.locator('iframe[title*="Count Dawn"]').count(), 0, "unbridged game cannot stay alive off-screen");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

for (const [width, height, browserName] of [[1280, 800, "chromium"], [390, 844, "chromium"], [390, 844, "webkit"]]) {
  test("desk overview retains the same live project, page, and scroll at " + width + " (" + browserName + ")", { timeout: 240000 }, async () => {
    const mobile = width === 390;
    const { browser, page, logs } = await launch({ width, height, mobile, browserName, reducedMotion: "reduce" });
    const press = (loc) => mobile ? loc.tap() : loc.click();
    try {
      const origin = "https://react-node-url-mdata-fetch-dotanv.netlify.app";
      let visits = 0;
      await openRoom(page);
      assert.equal(await page.locator("[data-desk-presentation] iframe").count(), 0, "no frame mounts before the workspace opens");
      // openRoom installs a generic game/project stub. Register the dedicated fixture last.
      await page.route(origin + "/**", (route) => {
        visits += 1;
        const path = new URL(route.request().url()).pathname;
        return route.fulfill({ contentType: "text/html", body: path === "/result"
          ? '<!doctype html><title>Project result</title><body style="height:2400px;margin:0;background:#0891b2"><h1>Latest result</h1>'
          : '<!doctype html><title>Project fixture</title><main style="padding:96px 12px"><a href="/result">Open result</a></main>' });
      });
      assert.equal(visits, 0);
      const desk = page.getByRole("button", { name: /^Computer:/ });
      await press(desk);
      await press(page.getByRole("button", { name: "Open project", exact: true }));
      const iframe = page.locator("[data-desk-presentation] iframe");
      const frame = iframe.contentFrame();
      const openResult = frame.getByRole("link", { name: "Open result" });
      if (mobile) await waitForLiveFrameInput(openResult);
      await (mobile ? openResult.tap() : openResult.press("Enter"));
      const heading = frame.getByRole("heading", { name: "Latest result", includeHidden: true });
      await heading.waitFor();
      await heading.evaluate(() => window.scrollTo(0, 320));
      const before = await heading.evaluate(() => ({ url: location.href, scroll: window.scrollY, viewport: window.innerWidth }));
      assert.ok(before.scroll > 250);
      const openedWidth = (await iframe.boundingBox()).width;
      const loadCount = visits;
      await press(page.getByRole("button", { name: "Back", exact: true }));
      await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
      const preview = page.locator("[data-desk-presentation=preview][data-desk-position=preview]");
      await preview.waitFor({ state: "visible" });
      assert.equal(await preview.getAttribute("inert"), "");
      assert.equal(await iframe.count(), 1);
      assert.deepEqual(await heading.evaluate(() => ({ url: location.href, scroll: window.scrollY, viewport: window.innerWidth })), before);
      await page.waitForFunction((width) => {
        const r = document.querySelector("[data-desk-presentation=preview][data-desk-position=preview]")?.getBoundingClientRect();
        return !!r && r.width > 30 && r.width < .6 * width;
      }, openedWidth, { timeout: 3000 });
      const previewBox = await preview.boundingBox();
      assert.ok(previewBox.width > 30 && previewBox.width < .6 * openedWidth, "preview fits the distant physical monitor");
      assert.notEqual(await preview.evaluate((node) => document.elementFromPoint(node.getBoundingClientRect().x + 12, node.getBoundingClientRect().y + 12)?.tagName), "IFRAME");
      assert.equal(await page.getByRole("button", { name: "Fullscreen", exact: true }).count(), 0, "preview has no exposed tab stop");
      if (mobile) {
        const originalFrame = await iframe.elementHandle();
        for (const [w, h] of [[844, 390], [390, 844]]) {
          await page.setViewportSize({ width: w, height: h });
          const wide = w > h;
          await page.waitForFunction((landscape) => {
            const el = document.querySelector("[data-desk-presentation=preview]");
            if (!el) return false;
            const frame = el.querySelector("iframe");
            return !!frame && (landscape ? frame.clientWidth > frame.clientHeight : frame.clientHeight > frame.clientWidth);
          }, wide, { timeout: 12000 });
          assert.equal(await iframe.evaluate((el, original) => el === original, originalFrame), true);
          assert.deepEqual(await heading.evaluate(() => ({ url: location.href, scroll: window.scrollY })), { url: before.url, scroll: before.scroll });
          await shot(page, "desk-live-preview-" + browserName + "-" + w);
        }
      } else {
        await shot(page, "desk-live-preview-" + width);
      }
      await press(desk);
      await page.locator("[data-desk-presentation=active][data-desk-position=active]").waitFor();
      assert.deepEqual(await heading.evaluate(() => ({ url: location.href, scroll: window.scrollY, viewport: window.innerWidth })), before);
      assert.equal(visits, loadCount, "the original cross-origin iframe survives navigation");
      await press(page.getByRole("button", { name: "Close project and go back to the project list" }));
      await iframe.waitFor({ state: "detached" });
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  });
}

async function releaseAboveHoop(page, touch, xOffset, id = 1) {
  const ball = await at(page, "ball");
  const rim = await at(page, "basketball-hoop-rim");
  const end = [rim[0] + xOffset, rim[1] - 33];
  if (touch) await touch.down(id, ...ball);
  else { await page.mouse.move(...ball); await page.mouse.down(); }
  try {
    for (let i = 1; i <= 15; i++) {
      // Lift clear of furniture before carrying the ball to the left wall.
      const p = i / 15;
      const x = ball[0] + (end[0] - ball[0]) * Math.max(0, (p - .25) / .75);
      const y = ball[1] + (end[1] - ball[1]) * Math.min(1, p / .8);
      if (touch) await touch.move(id, x, y);
      else await page.mouse.move(x, y);
      await sleep(45);
    }
    await page.waitForFunction(({ xy, target }) => {
      const p = window.__roomScreenOf("ball");
      const state = window.__roomHoop();
      return Math.abs(p[0] - xy[0]) < 20 && state.ball[1] > 1.92
        && (target ? Math.hypot(state.ball[0] + 3.14, state.ball[2] + 2.0) < .09 : state.ball[0] > -2.9);
    }, { xy: end, target: xOffset === 0 }, { timeout: 12000 });
    await page.waitForFunction(({ key }) => {
      // Let the held ball actually settle even on a slow CPU renderer.
      const p = window.__roomHoop().ball;
      const previous = window.__hoopTestSettle?.key === key ? window.__hoopTestSettle : null;
      const steady = previous && p.every((axis, n) => Math.abs(axis - previous.p[n]) < .0006)
        ? previous.steady + 1 : 0;
      window.__hoopTestSettle = { p, steady, key };
      return steady >= 4;
    }, { key: String(performance.now()) }, { timeout: 18000 });
    assert.equal(await page.evaluate(() => window.__roomHoop().total), 0, "a held ball never scores");
  } finally {
    if (touch) await touch.up(id);
    else await page.mouse.up();
  }
}

async function assertHoopClearance(page, { visible = true, minGap = 4 } = {}) {
  const layout = await page.evaluate(() => ({
    width: innerWidth, height: innerHeight,
    score: window.__roomScreenBounds("basketball-score-housing"),
    components: ["basketball-backboard", "basketball-hoop-rim", "basketball-hoop-net"]
      .map(name => window.__roomScreenBounds(name)),
  }));
  const { score, width, height, components } = layout;
  assert.ok(score && components.every(Boolean));
  if (visible) {
    assert.ok(score[0] >= 0 && score[1] >= 0 && score[2] <= width && score[3] <= height,
      "entire scoreboard inside the viewport: " + JSON.stringify(layout));
  }
  for (const shape of components) {
    const gap = Math.max(shape[0] - score[2], shape[1] - score[3], score[1] - shape[3]);
    assert.ok(gap >= minGap, "full scoreboard housing must clear each hoop part: " + JSON.stringify(layout));
  }
  return layout;
}

test("short landscape keeps the scoreboard clear of the whole hoop assembly", { timeout: 120000 }, async () => {
  const { browser, page, logs } = await launch({ width: 844, height: 390, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await assertHoopClearance(page);
    await shot(page, "hoop-score-clearance-landscape");
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});

test("basketball miss does not count; mouse can score and Reset clears the wall display", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    assert.ok((await at(page, "basketball-hoop-rim"))[0] < (await at(page, "wheel-station-arcade"))[0]);
    const score = await at(page, "basketball-hoop-score");
    const rim = await at(page, "basketball-hoop-rim");
    assert.ok(score[0] < rim[0] - 14, "wall display sits to the left of the rim");
    await assertHoopClearance(page);
    await shot(page, "hoop-score-clearance-desktop");
    await releaseAboveHoop(page, null, 64);
    await page.waitForFunction(() => window.__roomHoop().ball[1] < 1);
    assert.equal(await page.evaluate(() => window.__roomHoop().total), 0);
    await reset(page).click();
    await page.waitForSelector('[data-room-reset="hidden"]');
    await releaseAboveHoop(page, null, 0);
    await page.waitForFunction(() => window.__roomHoop().total === 1);
    await page.waitForFunction(() => window.__roomHoop().ball[1] < 1);
    assert.equal(await page.evaluate(() => window.__roomHoop().total), 1);
    assert.equal(await page.evaluate(() => window.__roomHoop().sparks), 0, "reduced motion suppresses sparks");
    assert.equal(await attr(page, "station"), "overview");
    await reset(page).click();
    await page.waitForFunction(() => window.__roomHoop().total === 0);
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});

test("portrait touch reveals the wall hoop and makes a basket with a brief spark burst", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "no-preference" });
  try {
    await openRoom(page);
    const touch = await touchSession(page);
    const before = await at(page, "basketball-hoop-rim");
    await assertHoopClearance(page, { visible: false, minGap: 1 });
    await touch.down(41, 62, 285);
    for (let i = 1; i <= 7; i++) {
      await touch.move(41, 62 + i * 38, 285);
      await sleep(36);
    }
    await touch.up(41);
    await page.waitForFunction((x) => {
      const rim = window.__roomScreenOf("basketball-hoop-rim");
      const score = window.__roomScreenOf("basketball-hoop-score");
      return rim[0] > x + 20 && rim[0] > 24 && score[0] < rim[0] - 14;
    }, before[0], { timeout: 15000 });
    await releaseAboveHoop(page, touch, 0, 42);
    await page.waitForFunction(() => window.__roomHoop().total === 1 && window.__roomHoop().sparks > 0);
    await page.waitForFunction(() => window.__roomHoop().total === 1 && window.__roomHoop().sparks === 0);
    // A second portrait swivel brings the board clear of the left edge.
    const beforeExtraPan = await at(page, "basketball-hoop-score");
    await touch.down(43, 62, 285);
    for (let i = 1; i <= 5; i++) {
      await touch.move(43, 62 + i * 34, 285);
      await sleep(36);
    }
    await touch.up(43);
    await page.waitForFunction((x) => {
      const score = window.__roomScreenOf("basketball-hoop-score");
      const rim = window.__roomScreenOf("basketball-hoop-rim");
      return score[0] > Math.max(35, x + 28) && score[0] < rim[0] - 14;
    }, beforeExtraPan[0], { timeout: 15000 });
    // The threshold above only proves the pan revealed the scoreboard. The camera can
    // still be easing. Wait for a small, time-bounded span of projected motion; the
    // overview intentionally keeps a slow breathing drift after the swivel settles.
    await page.evaluate(() => { window.__hoopPanSamples = []; });
    await page.waitForFunction(() => {
      const score = window.__roomScreenOf("basketball-hoop-score");
      const now = performance.now();
      const samples = window.__hoopPanSamples;
      samples.push({ now, x: score[0], y: score[1] });
      while (samples.length > 2 && samples[1].now <= now - 300) samples.shift();
      const x = samples.map(p => p.x);
      const y = samples.map(p => p.y);
      return samples.length >= 3 && now - samples[0].now >= 300 &&
        Math.max(...x) - Math.min(...x) <= .5 && Math.max(...y) - Math.min(...y) <= .5;
    }, undefined, { timeout: 15000 });
    await assertHoopClearance(page);
    await shot(page, "hoop-score-clearance-portrait");
    assert.equal(await attr(page, "station"), "overview");
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});
