import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, shot, sleep, touchSession } from "./lib.mjs";
import { openRoom, at, drag, dist, reset } from "./room-interaction-helpers.mjs";

const LAMP_IDS = ["lamp-left", "lamp-mid", "lamp-right"];

// The aggregate budget includes real software-rendered input, audio, screenshot and browser cleanup.
// Individual lamp, audio and Reset waits still retain their original deadlines.
test("pulling down every lamp starts the disco, reduced motion holds it still, and Reset ends it", { timeout: 240000 }, async () => {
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
    console.log("[disco] room settled");
    const party = page.locator('[data-room][data-room-disco="true"]');
    assert.equal(await party.count(), 0);
    for (const [i, id] of LAMP_IDS.entries()) {
      const home = await at(page, id);
      console.log("[disco] drag", id, home);
      // Keep the real held pull, but avoid redundant input round trips on software WebGL.
      await drag(page, [home[0], home[1] + 8], [0, 265], { steps: 8, hold: 2700 });
      await page.waitForFunction(([id, home]) => window.__roomScreenOf(id)?.[1] > home[1] + 140, [id, home], { timeout: 25000 });
      console.log("[disco] lamp displaced", id);
      if (i < 2) { assert.equal(await party.count(), 0); assert.equal(musicRequests, 0); }
    }
    await party.waitFor({ timeout: 25000 });
    console.log("[disco] party visible", { musicRequests });
    await page.waitForFunction(() => window.__discoLoops.started === 1, null, { timeout: 25000 });
    console.log("[disco] loop started");
    assert.equal(musicRequests, 1, "download and decode only when the party starts");
    await page.getByRole("button", { name: "Room sound settings" }).click();
    const mute = page.getByRole("checkbox", { name: "Mute room sounds" });
    await mute.check({ timeout: 20000 });
    await page.waitForFunction(() => window.__discoLoops.stopped === 1, null, { timeout: 20000 });
    console.log("[disco] loop stopped by mute");
    await mute.uncheck({ timeout: 20000 });
    await page.waitForFunction(() => window.__discoLoops.started === 2, null, { timeout: 20000 });
    assert.equal(musicRequests, 1, "unmute reuses the already fetched loop");
    await page.getByRole("button", { name: "Room sound settings" }).click();

    console.log("[disco] mute/unmute passed");
    // Read geometry from one frame rather than making nine browser round trips.
    const [top, bottom, [, signY], ...heads] = await page.evaluate(() =>
      ["disco-ball-top", "disco-ball-bottom", "neon-sign", ...Array.from({ length: 6 }, (_, i) => `disco-head-${i}`)]
        .map((id) => window.__roomScreenOf(id)));
    assert.ok(top[1] > 0 && bottom[1] < signY - 18, "the ball fits above the neon sign");
    for (const head of heads) {
      assert.ok(head && head[0] > 0 && head[0] < 1280 && head[1] > 0 && head[1] < signY - 18, "all six heads fit above the sign");
    }
    const still = await at(page, "disco-debug-tile");
    await sleep(550);
    const next = await at(page, "disco-debug-tile");
    assert.ok(dist(still, next) < 1, "reduced motion leaves the ball stationary");
    console.log("[disco] geometry verified, capturing screenshot");
    await shot(page, "man-cave-disco-desktop");
    console.log("[disco] screenshot captured");
    await reset(page).click({ timeout: 20000 });
    await party.waitFor({ state: "detached", timeout: 20000 });
    console.log("[disco] Reset exited party");
    await page.waitForFunction(() => window.__discoLoops.stopped === 2, null, { timeout: 20000 });
    console.log("[disco] Reset stopped the loop");
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});

for (const reducedMotion of ["no-preference", "reduce"]) {
  test('third lamp disco camera: ' + reducedMotion, { timeout: 180000 }, async () => {
    const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion });
    try {
      await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]', { timeout: 60000 });
      const screen = (name) => page.evaluate((id) => window.__roomScreenOf(id), name);
      await page.waitForFunction(() => !!window.__roomScreenOf?.("neon-sign"));
      const original = await screen("neon-sign");
      if (reducedMotion === "no-preference") {
        await page.evaluate(() => {
          let since;
          let frames = 0;
          const observe = (now) => {
            const pt = window.__roomScreenOf("disco-ball");
            if (pt && Math.hypot(pt[0] - 640, pt[1] - 400) < 18) {
              since ??= now;
              frames++;
              if (now - since >= 650 && frames >= 3) {
                window.__discoHeldCenter = true;
                return;
              }
            } else {
              since = undefined;
              frames = 0;
            }
            requestAnimationFrame(observe);
          };
          requestAnimationFrame(observe);
        });
      }
      for (const id of ["lamp-left", "lamp-mid", "lamp-right"]) {
        const [x, y] = await screen(id);
        await page.mouse.move(x, y + 8);
        await page.mouse.down();
        for (let i = 1; i <= 21; i++) {
          await page.mouse.move(x, y + 8 + 265 * i / 21);
          await sleep(30);
        }
        if (id !== "lamp-right") await sleep(2700);
        else {
          await page.waitForSelector('[data-room-disco="true"]', { timeout: 10000 });
          if (reducedMotion === "no-preference") {
            await page.waitForFunction(() => window.__discoHeldCenter === true, undefined, { timeout: 8000 });
          } else {
            const stationary = await screen("neon-sign");
            assert.ok(Math.hypot(original[0] - stationary[0], original[1] - stationary[1]) < 2,
              "reduced motion keeps the framing");
          }
        }
        await page.mouse.up();
      }
      await page.waitForFunction((prev) => {
        const pt = window.__roomScreenOf("neon-sign");
        return pt && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 20;
      }, original, { timeout: 10000 });
      await page.locator('[data-room-reset="shown"]').click();
      await page.waitForSelector('[data-room-disco="false"]');
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  });
}

test("Overview starts wide and returning resets a manual pinch", { timeout: 100000 }, async () => {
  const {browser, page} = await launch({width: 844, height: 390, touch: true, reducedMotion: "reduce"});
  try {
    await page.goto(BASE + "/?mode=explore", {waitUntil: "domcontentloaded"});
    await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]', {timeout: 60000});
    const width = () => {
      const left = window.__roomScreenOf?.("lamp-left");
      const right = window.__roomScreenOf?.("lamp-right");
      return left && right ? right[0] - left[0] : null;
    };
    await page.waitForFunction(width);
    const wide = await page.evaluate(width);
    const touch = await touchSession(page);
    await touch.down(1, 370, 250);
    await touch.down(2, 470, 250);
    await touch.move(1, 320, 250);
    await touch.move(2, 520, 250);
    await touch.up(1);
    await touch.up(2);
    const close = await page.evaluate(width);
    assert.ok(close > wide * 1.25, "pinching in stays available in Overview");
    await page.getByRole("button", {name: /^Whiteboard:/}).tap();
    await page.waitForSelector('[data-room][data-station="whiteboard"][data-settled="true"]');
    await page.getByRole("button", {name: "Back", exact: true}).tap();
    await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
    assert.ok(Math.abs(await page.evaluate(width) - wide) < 2, "return restored widest default");
  } finally { await browser.close(); }
});
