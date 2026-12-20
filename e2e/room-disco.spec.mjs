import { test } from "node:test";
import assert from "node:assert/strict";
import { launch, realErrors, shot, sleep } from "./lib.mjs";
import { openRoom, at, drag, dist, reset } from "./room-interaction-helpers.mjs";

const LAMP_IDS = ["lamp-left", "lamp-mid", "lamp-right"];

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
