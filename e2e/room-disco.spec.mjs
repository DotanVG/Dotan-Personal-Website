import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, shot, sleep, touchSession } from "./lib.mjs";
import { openRoom, at, drag, dist, reset } from "./room-interaction-helpers.mjs";

const LAMP_IDS = ["lamp-left", "lamp-mid", "lamp-right"];
// Real held input; eight interpolation steps are enough to exercise the rope
// drag while avoiding dozens of SwiftShader/compositor round trips per case.
const LAMP_PULL = { distance: 265, steps: 8, hold: 2700 };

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
      await drag(page, [home[0], home[1] + 8], [0, LAMP_PULL.distance], LAMP_PULL);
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
    const { browser, page, logs } = await launch({ width: 1280, height: 800, touch: true, reducedMotion });
    try {
      await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]', { timeout: 60000 });
      const screen = (name) => page.evaluate((id) => window.__roomScreenOf(id), name);
      await page.waitForFunction(() => !!window.__roomScreenOf?.("neon-sign"));
      const original = await screen("neon-sign");
      const phase = (name) => console.log(`[disco-camera:${reducedMotion}] ${name}`);
      phase("room settled");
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
      for (const id of LAMP_IDS) {
        const [x, y] = await screen(id);
        phase(`pulling ${id}`);
        await page.mouse.move(x, y + 8);
        await page.mouse.down();
        for (let i = 1; i <= LAMP_PULL.steps; i++) {
          await page.mouse.move(x, y + 8 + LAMP_PULL.distance * i / LAMP_PULL.steps);
          await sleep(30);
        }
        if (id !== "lamp-right") await sleep(LAMP_PULL.hold);
        else {
          await page.waitForSelector('[data-room-disco="true"]', { timeout: 10000 });
          if (reducedMotion === "no-preference") {
            await page.waitForFunction(() => window.__discoHeldCenter === true, undefined, { timeout: 8000 });
          } else {
            const stationary = await screen("neon-sign");
            assert.ok(Math.hypot(original[0] - stationary[0], original[1] - stationary[1]) < 2,
              "reduced motion keeps the framing");
          }
          phase("party and reveal framing verified while third lamp is held");
        }
        await page.mouse.up();
      }
      await page.waitForFunction((prev) => {
        const pt = window.__roomScreenOf("neon-sign");
        return pt && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 20;
      }, original, { timeout: 10000 });
      phase("Overview framing restored");
      const motion = () => page.evaluate(() => window.__roomDiscoMotion());
      const sample = async () => {
        const from = await motion();
        await sleep(520);
        const to = await motion();
        return { velocity: to.velocity, angle: to.angle - from.angle, sweep: Math.hypot(...to.sweep.map((v, i) => v - from.sweep[i])) };
      };
      const [x, y] = await screen("disco-ball");
      if (reducedMotion === "no-preference") {
        const baseline = await sample();
        assert.ok(baseline.angle > 0, "normal disco rotation is running");
        // CDP timestamps describe the real gesture cadence. Waiting for each
        // input's ACK can otherwise add >600ms on software WebGL, which is
        // correctly classified as holding still rather than flicking.
        const cdp = await page.context().newCDPSession(page);
        const mouseStart = Date.now() / 1000;
        const mouse = (type, offset, ms, buttons) => cdp.send("Input.dispatchMouseEvent", {
          type, x: x + offset, y, timestamp: mouseStart + ms / 1000,
          button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1,
        });
        await mouse("mouseMoved", 0, 0, 0);
        await mouse("mousePressed", 0, 8, 1);
        await mouse("mouseMoved", 16, 22, 1);
        await mouse("mouseMoved", 46, 42, 1);
        await mouse("mouseReleased", 46, 57, 0);
        const fast = await page.waitForFunction(() => {
          const velocity = window.__roomDiscoMotion()?.velocity ?? 0;
          return velocity > 2.3 ? velocity : false;
        }, null, { timeout: 4000 });
        assert.ok(await fast.jsonValue() <= 3, "a hard flick reaches the higher speed without exceeding the cap");
        const flick = await sample();
        assert.ok(flick.velocity > baseline.velocity * 1.6, "mouse flick carries momentum after release");
        assert.ok(flick.sweep > 0.002, `stage heads sweep during the ball's extra rotation: ${JSON.stringify({ baseline, flick })}`);
        await page.waitForFunction((velocity) => {
          const motion = window.__roomDiscoMotion();
          return motion && motion.velocity < velocity / 1.2;
        }, flick.velocity, { timeout: 12000 });
        const settled = await sample();
        assert.ok(flick.velocity > settled.velocity * 1.2 && settled.velocity >= baseline.velocity, "it eases back toward normal");
        const [tx, ty] = await screen("disco-ball");
        const touchStart = Date.now() / 1000;
        const touch = (type, offset, ms) => cdp.send("Input.dispatchTouchEvent", {
          type, timestamp: touchStart + ms / 1000,
          touchPoints: type === "touchEnd" ? [] : [{ id: 1, x: tx + offset, y: ty, radiusX: 8, radiusY: 8, force: 1 }],
        });
        // Record the brief reversal in the browser; a later host read may arrive
        // after inertia has already restored the usual direction.
        await page.evaluate(() => {
          let previous;
          const deadline = performance.now() + 30000;
          const observeReverse = (now) => {
            const current = window.__roomDiscoMotion();
            if (previous?.velocity < -0.2 && current?.velocity < 0 && current.angle < previous.angle) {
              window.__discoReverseSample = { velocity: current.velocity, angle: current.angle - previous.angle };
              return;
            }
            previous = current;
            if (now < deadline) requestAnimationFrame(observeReverse);
          };
          requestAnimationFrame(observeReverse);
        });
        await touch("touchStart", 0, 0);
        await touch("touchMove", -16, 18);
        await touch("touchMove", -42, 37);
        await touch("touchEnd", -42, 52);
        const observation = await page.waitForFunction(() => window.__discoReverseSample);
        const reverse = await observation.jsonValue();
        assert.ok(reverse.velocity < 0 && reverse.angle < 0, "an opposite touch flick reverses the ball briefly");
      } else {
        const before = await motion();
        await drag(page, [x, y], [50, 0], { steps: 3 });
        assert.deepEqual(await motion(), before, "reduced motion keeps the ball and lights stationary under a swipe");
      }
      phase("spin behavior verified");
      await page.locator('[data-room-reset="shown"]').click();
      await page.waitForSelector('[data-room-disco="false"]');
      await page.waitForFunction(() => window.__roomDiscoMotion() === null);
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
