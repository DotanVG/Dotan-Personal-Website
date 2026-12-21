import { test } from "node:test";
import assert from "node:assert/strict";
import { launch, realErrors, shot, sleep, touchSession } from "./lib.mjs";
import { room, reset, attr, at, openRoom, drag, dist } from "./room-interact-lib.mjs";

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
    await page.mouse.move(home[0], home[1]);
    await page.mouse.down();
    await page.mouse.move(660, 330, { steps: 12 }); // cross into the computer's hover zone
    await page.waitForFunction(() => ["arcade", "computer", "whiteboard"].every((id) => window.__roomLighting(id).beam === 0));
    assert.equal(await attr(page, "glow"), "none", "holding a prop does not light stations underneath it");
    await page.mouse.move(home[0] + 220, home[1] - 40, { steps: 8 });
    await page.mouse.up();
    await page.mouse.move(640, 30);
    await page.mouse.move(660, 330);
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
    await page.mouse.move(660, 330); // computer, whose middle lamp is down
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

test("station spotlight narrows and brightens on hover or focus, then restores", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800 });
  try {
    await openRoom(page);
    assert.equal(await attr(page, "glow"), "none");
    await page.mouse.move(660, 330); // the monitor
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

test("pulling down every lamp starts the disco, reduced motion holds it still, and Reset ends it", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await page.addInitScript(() => {
      window.__discoLoops = { started: 0, stopped: 0 };
      const start = AudioBufferSourceNode.prototype.start;
      const stop = AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.start = function (...args) {
        const result = start.apply(this, args);
        if (this.loop && this.buffer?.duration > 15) window.__discoLoops.started++;
        return result;
      };
      AudioBufferSourceNode.prototype.stop = function (...args) {
        const result = stop.apply(this, args);
        if (this.loop && this.buffer?.duration > 15) window.__discoLoops.stopped++;
        return result;
      };
    });
    let musicRequests = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/audio/man-cave-disco.mp3") musicRequests++;
    });

    await openRoom(page);
    const party = page.locator('[data-room][data-room-disco="true"]');
    assert.equal(await party.count(), 0);
    for (const [i, id] of LAMP_IDS.entries()) {
      const home = await at(page, id);
      await drag(page, [home[0], home[1] + 8], [0, 265], { steps: 21, hold: 2700 });
      await page.waitForFunction(([id, home]) => window.__roomScreenOf(id)?.[1] > home[1] + 140, [id, home]);
      if (i < 2) { assert.equal(await party.count(), 0); assert.equal(musicRequests, 0); }
    }
    await party.waitFor();
    await page.waitForFunction(() => window.__discoLoops.started === 1);
    assert.equal(musicRequests, 1, "download and decode only when the party starts");
    await page.getByRole("button", { name: "Room sound settings" }).click();
    const mute = page.getByRole("checkbox", { name: "Mute room sounds" });
    await mute.check();
    await page.waitForFunction(() => window.__discoLoops.stopped === 1);
    await mute.uncheck();
    await page.waitForFunction(() => window.__discoLoops.started === 2);
    assert.equal(musicRequests, 1, "unmute reuses the already fetched loop");
    await page.getByRole("button", { name: "Room sound settings" }).click();

    const top = await at(page, "disco-ball-top");
    const bottom = await at(page, "disco-ball-bottom");
    const [, signY] = await at(page, "neon-sign");
    assert.ok(top[1] > 0 && bottom[1] < signY - 18, "the ball fits above the neon sign");
    for (let i = 0; i < 6; i++) {
      const head = await at(page, `disco-head-${i}`);
      assert.ok(head && head[0] > 0 && head[0] < 1280 && head[1] > 0 && head[1] < signY - 18, "all six heads fit above the sign");
    }
    const still = await at(page, "disco-debug-tile");
    await sleep(550);
    const next = await at(page, "disco-debug-tile");
    assert.ok(dist(still, next) < 1, "reduced motion leaves the ball stationary");
    await shot(page, "man-cave-disco-desktop");
    await reset(page).click();
    await party.waitFor({ state: "detached" });
    await page.waitForFunction(() => window.__discoLoops.stopped === 2);
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});
