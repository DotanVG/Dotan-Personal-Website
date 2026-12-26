import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { BASE, OUT, launch, realErrors, report, shot, touchSession } from "./lib.mjs";

// Windows headless WebKit can omit the WebGL layer in a screenshot after
// rotation. Check the actual red lens under the DOM hit area in both engines.
async function checkLens(page, press) {
  const button = await press.elementHandle();
  assert.ok(button, "coin return keeps its hit target");
  // The drawing buffer and projected hit area can resize on different frames.
  await page.waitForFunction(button => {
    const canvas = document.querySelector("[data-room-canvas] canvas");
    const gl = canvas.getContext("webgl2");
    const rect = button.getBoundingClientRect();
    const x = Math.round(rect.left * canvas.width / canvas.clientWidth);
    const y = canvas.height - Math.round((rect.top + rect.height / 2) * canvas.height / canvas.clientHeight);
    const width = Math.round(rect.width * canvas.width / canvas.clientWidth);
    if (width <= 0 || x < 0 || x + width > canvas.width || y < 0 || y >= canvas.height) return false;
    const pixels = new Uint8Array(width * 4);
    gl.readPixels(x, y, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let red = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 145 && pixels[i] > pixels[i + 1] * 2) red++;
    }
    return red / width > 0.2;
  }, button, { timeout: 4000 });
}

// The short cabinet apron shares screen space with picker hardware. Click a
// point on the actual face, not the center of its box if a control is in front.
async function cabinetPoint(button, relative = false) {
  const result = await button.evaluate(async (el, relative) => {
    let signature = "", frames = 0;
    const start = performance.now();
    const deadline = start + 8000;
    let samples = 0, hitSamples = 0, maxStable = 0;
    while (performance.now() < deadline) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const r = el.getBoundingClientRect();
      let point = null;
      for (const v of [0.75, 0.5, 0.25]) {
        for (const u of [0.5, 0.3, 0.7, 0.15, 0.85]) {
          const x = Math.round(r.left + r.width * u), y = Math.round(r.top + r.height * v);
          const inset = relative ? 8 : 0;
          if ([[0, 0], [inset, 0], [-inset, 0], [0, inset], [0, -inset]].every(([dx, dy]) => document.elementFromPoint(x + dx, y + dy) === el)) {
            point = [x, y];
            break;
          }
        }
        if (point) break;
      }
      const current = point && [r.x, r.y, r.width, r.height, ...point].map(n => Math.round(n * 2)).join(",");
      frames = current ? (current === signature ? frames + 1 : 1) : 0;
      samples++; hitSamples += point ? 1 : 0; maxStable = Math.max(maxStable, frames);
      if (frames === 4) return { value: relative ? { x: point[0] - r.left, y: point[1] - r.top } : point, ms: Math.round(performance.now()-start), samples, hitSamples, maxStable, view:[innerWidth,innerHeight] };
      signature = current;
    }
    return { ms: Math.round(performance.now()-start), samples, hitSamples, maxStable, view:[innerWidth,innerHeight], rect:el.getBoundingClientRect().toJSON() };
  }, relative);
  console.log("[cabinet-point]", JSON.stringify(result));
  if (!result.value) throw new Error("Cabinet face did not reach a stable, unobstructed touch point");
  return result.value;
}

async function useCabinetFace(button, touch) {
  // Verify the current control-aware position again before native dispatch.
  const options = { position: await cabinetPoint(button, true) };
  if (touch) await button.tap(options);
  else await button.click(options);
}

async function tapCabinet(button) {
  // The face is under projected picker controls in landscape. Resolve the
  // point relative to the element, then let Playwright check that the face
  // still owns the location immediately before sending a real device tap.
  await button.tap({ position: await cabinetPoint(button, true) });
  const target = await button.page().evaluate(() => window.cabinetPointers.findLast(e => e.type === "pointerdown"));
  assert.ok(target?.isTrusted && target.pointerType === "touch" && target.label === "Below deck", JSON.stringify(target));
}

for (const browserName of ["chromium", "webkit"]) {
  const reduced = browserName === "webkit";
  test(browserName + ": lower cabinet, physical return, room lifetime and audio", { timeout: 360000 }, async () => {
    const { browser, page, logs } = await launch({
      browserName, mobile: true, width: 390, height: 844, reducedMotion: reduced ? "reduce" : "no-preference",
      init: () => {
        window.sounds = [];
        window.cabinetPointers = [];
        for (const type of ["pointerdown", "pointerup", "pointercancel"]) {
          addEventListener(type, event => {
            const { clientX: x, clientY: y, isTrusted, pointerType } = event;
            const label = event.target?.closest?.("button")?.getAttribute("aria-label");
            window.cabinetPointers.push({ type, x, y, label, isTrusted, pointerType });
            if (window.cabinetPointers.length > 12) window.cabinetPointers.shift();
          }, true);
        }
        if (!window.AudioBufferSourceNode) return;
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
          window.sounds.push(Math.round(this.buffer.duration * 1000));
          return start.apply(this, args);
        };
      },
    });
    const button = name => page.getByRole("button", { name });
    const press = button("Press coin return");
    const hint = button("Below deck");
    const enter = async () => {
      await button(/^Arcade:/).tap();
      await hint.waitFor();
      // The projection can be present before camera travel settles. Tap the
      // visible cabinet after arrival, not an earlier moving screen coordinate.
      await page.locator('[data-room][data-station="arcade"][data-settled="true"]').waitFor();
    };
    const settled = count => page.waitForFunction(n => {
      const state = window.__roomCoins();
      return state.count === n && !state.active && !state.pending;
    }, count);
    const capture = name => shot(page, "coins-" + browserName + "-" + name);
    try {
      await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]', { timeout: 60000 });
      assert.deepEqual(await page.evaluate(() => window.sounds), []);
      await enter();
      await page.locator('[data-cabinet-selected="true"]:focus').waitFor();
      await page.keyboard.press("ArrowRight");
      const selected = page.locator('[data-cabinet-selected="true"]');
      await page.waitForTimeout(400);
      const title = await selected.textContent();
      await capture("picker");
      if (reduced) {
        await page.keyboard.press("Shift+Tab");
        assert.ok(await hint.evaluate(el => document.activeElement === el));
        await page.keyboard.press("Enter");
      } else {
        const touch = await touchSession(page);
        await touch.down(1, 195, 725);
        await touch.move(1, 195, 690);
        await touch.move(1, 196, 590);
        await touch.up(1);
      }
      await press.waitFor();
      await checkLens(page, press);
      assert.equal(await page.evaluate(() => scrollY), 0);
      assert.equal(await page.evaluate(() => window.__roomCoins().reduced), reduced);
      await capture("door");
      await page.evaluate(() => {
        window.samples = [];
        const sample = time => {
          const { count, active, pending, first, press } = window.__roomCoins();
          window.samples.push({ time, count, active, pending, y: first?.y, z: first?.z, press });
          if (count < 555 || active) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      await press.tap();
      await settled(1);
      const first = await page.evaluate(() => window.__roomCoins().first);
      assert.ok(first.y > 0 && first.y < 0.005);
      assert.ok(first.z > 0.392);
      await capture("first");
      await press.focus();
      await page.keyboard.press("Space");
      await settled(2);
      const sounds = await page.evaluate(() => window.sounds);
      if (await page.evaluate(() => !!window.AudioBufferSourceNode)) {
        assert.equal(sounds.filter(ms => ms === 75).length, 2, JSON.stringify(sounds));
        assert.equal(sounds.filter(ms => ms === 260).length, 2, JSON.stringify(sounds));
      } else {
        assert.equal(browserName, "webkit");
        assert.deepEqual(sounds, []);
      }
      await press.click();
      // The in-page sampler proves progressive rendered motion. Do not pause
      // the compositor for a screenshot or API round trips during this interval.
      await settled(555);
      await press.focus();
      for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
      await settled(555);
      assert.equal(await page.getByText("555 coins", { exact: true }).count(), 0, "the room never displays a coin count");
      await capture("settled");
      const samples = await page.evaluate(() => window.samples);
      const flow = samples.filter(s => s.count > 2);
      const intervals = flow.slice(1).map((s,i) => s.time - flow[i].time).sort((a,b) => a-b);
      const stats = {
        browser: browser.version(), frames: flow.length, ms: flow.at(-1).time - flow[0].time,
        peakActive: Math.max(...flow.map(s => s.active)), p95: intervals[Math.floor(intervals.length * 0.95)],
        quality: await page.locator("[data-room]").getAttribute("data-quality"),
      };
      console.log(stats);
      report("coins-" + browserName, { stats, samples });
      const emitted = await page.evaluate(() => window.__roomCoins().firstEmission);
      assert.ok(emitted && emitted.y > 0.15 && emitted.z < 0.47 && emitted.press > 0, JSON.stringify(emitted));
      assert.ok(samples.some(s => s.count === 1 && s.active > 0 && s.y > 0.005), "first coin must be visible in flight");
      assert.ok(flow.length > 10 && stats.peakActive < 120 && stats.ms < 15000, JSON.stringify(stats));
      assert.ok(flow.every((s,i) => s.count + s.pending === 555 && (!i || s.count >= flow[i-1].count)));
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForTimeout(reduced ? 300 : 1750);
      await checkLens(page, press);
      if (browserName === "webkit") {
        const png = await page.locator("[data-room-canvas] canvas").evaluate(c => c.toDataURL().split(",")[1]);
        writeFileSync(OUT + "/coins-webkit-landscape-buffer.png", Buffer.from(png, "base64"));
      } else await capture("landscape");
      await press.tap();
      await settled(555);
      await page.keyboard.press("Escape");
      await hint.waitFor();
      assert.equal(await selected.textContent(), title);
      await useCabinetFace(hint, false);
      await press.waitFor();
      await settled(555);
      await page.keyboard.press("Escape");
      await hint.waitFor();
      await page.keyboard.press("Escape");
      await page.locator('[data-station="overview"][data-settled="true"]').waitFor();
      await page.getByRole("switch", { name: "Room sound" }).click();
      await enter();
      await tapCabinet(hint);
      await press.waitFor();
      assert.equal(await page.locator('[data-room-panel="arcade"] iframe').count(), 0);
      await settled(555);
      await button(/^Back$/).click();
      await button("Reset room").click();
      await settled(0);
      // Coin count resets before the camera. Start the next journey only after
      // Reset's Overview arrival, so the native touch uses the new cabinet pose.
      await page.locator('[data-room][data-station="overview"][data-settled="true"]').waitFor();
      await enter();
      await tapCabinet(hint);
      await press.waitFor();
      assert.equal(await page.locator('[data-room-panel="arcade"] iframe').count(), 0);
      const before = await page.evaluate(() => window.sounds.length);
      await press.tap();
      await settled(1);
      assert.equal(await page.evaluate(() => window.sounds.length), before);
      assert.deepEqual(realErrors(logs), []);
    } catch (error) {
      console.log(realErrors(logs), await page.evaluate(() => [window.__roomCoins?.(), window.sounds?.slice(0,8), document.activeElement?.outerHTML.slice(0,160), window.cabinetPointers]));
      await capture("failure");
      throw error;
    } finally { await browser.close(); }
  });
}

test("mobile: cabinet face tap and swipe reveal hidden coin deck without activating it", { timeout: 300000 }, async () => {
  const { browser, page, logs } = await launch({ mobile: true, width: 390, height: 844, reducedMotion: "reduce" });
  try {
    await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]');
    await page.getByRole("button", { name: /^Arcade:/ }).tap();
    const bottom = page.getByRole("button", { name: "Below deck" });
    const coin = page.getByRole("button", { name: "Press coin return" });
    const untouched = () => page.evaluate(() => {
      const { count, pending, active } = window.__roomCoins();
      return [count, pending, active];
    });
    await bottom.waitFor();
    assert.equal(await bottom.textContent(), "");
    await useCabinetFace(bottom, true);
    await coin.waitFor();
    assert.deepEqual(await untouched(), [0, 0, 0]);
    assert.equal(await page.getByRole("button", { name: "Back to games" }).count(), 0);
    assert.equal(await page.locator('[data-room-panel="arcade"] iframe').count(), 0);
    await page.keyboard.press("Escape");
    await bottom.waitFor();
    const t = await touchSession(page);
    const box = await bottom.boundingBox();
    assert.ok(box);
    const x = box.x + box.width / 2, y = Math.min(box.y + box.height / 2, 740);
    assert.ok(await bottom.evaluate((el, [x, y]) => document.elementFromPoint(x, y) === el, [x, y]));
    await t.down(3, x, y);
    await t.move(3, x, y - 70);
    await t.cancel();
    assert.equal(await coin.count(), 0, "cancelled swipe cannot enter the lower deck");
    await t.down(1, x, y);
    await t.move(1, x, y - 70);
    await t.up(1);
    await coin.waitFor();
    assert.deepEqual(await untouched(), [0, 0, 0]);
    await t.down(2, 190, 425);
    await t.move(2, 190, 530);
    await t.up(2);
    await bottom.waitFor();
    assert.deepEqual(await untouched(), [0, 0, 0]);
    await page.setViewportSize({ width: 844, height: 390 });
    await useCabinetFace(bottom, true);
    await coin.waitFor();
    assert.deepEqual(await untouched(), [0, 0, 0]);
    await page.keyboard.press("Escape");
    await bottom.waitFor();
    const [ax, ay] = await cabinetPoint(bottom);
    assert.ok(ay < 330, "landscape tap target must be above the dock");
    assert.ok(await bottom.evaluate((el, [x, y]) => document.elementFromPoint(x, y) === el, [ax, ay]));
    await t.down(4, ax, ay);
    await t.move(4, ax, ay - 70);
    await t.up(4);
    await coin.waitFor();
    assert.deepEqual(await untouched(), [0, 0, 0]);
    await t.down(5, 32, 245);
    await t.move(5, 32, 165);
    await t.up(5);
    await page.locator('[data-room][data-station="overview"][data-settled="true"]').waitFor();
    assert.equal(await coin.count(), 0);
    assert.deepEqual(await untouched(), [0, 0, 0]);
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});

for (const browserName of ["chromium", "webkit"]) {
  test(browserName + ": desktop arcade changes decks by click, wheel and mouse drag", { timeout: 300000 }, async () => {
    const { browser, page, logs } = await launch({ browserName, width: 1366, height: 768, reducedMotion: "reduce" });
    try {
      await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
      const room = page.locator("[data-room][data-ready=true][data-settled=true]");
      await room.waitFor();
      assert.equal(await page.locator("[data-room-hint]").count(), 0);
      await page.getByRole("button", { name: /^Arcade:/ }).click();
      const bottom = page.getByRole("button", { name: "Below deck" });
      const coin = page.getByRole("button", { name: "Press coin return" });
      const assertCoinUntouched = async () => {
        await coin.waitFor();
        assert.deepEqual(await page.evaluate(() => { const { count, pending, active } = window.__roomCoins(); return [count, pending, active]; }), [0, 0, 0], "deck navigation does not trigger the coin return");
      };
      await bottom.waitFor();
      await useCabinetFace(bottom, false);
      await assertCoinUntouched();
      await coin.press("ArrowDown");

      await bottom.waitFor();
      await page.getByRole("option").first().hover();
      await page.mouse.wheel(0, 110);
      assert.equal(await coin.count(), 0, "wheel over a game tile must stay with the picker");
      await page.mouse.move(...await cabinetPoint(bottom));
      await Promise.all([120, 80, 48, 30].map(delta => page.mouse.wheel(0, delta)));
      await assertCoinUntouched(); // the opening wheel burst may not also exit
      await page.mouse.move(35, 350);
      await page.waitForTimeout(450); // release the wheel before a distinct gesture
      await page.mouse.wheel(0, -120);

      await bottom.waitFor();
      await page.setViewportSize({ width: 960, height: 540 });
      const [x, y] = await cabinetPoint(bottom);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - 88, { steps: 5 });
      await page.mouse.up();
      await assertCoinUntouched();
      await page.mouse.move(32, 230);
      await page.mouse.down();
      await page.mouse.move(32, 325, { steps: 5 });
      await page.mouse.up();
      await bottom.waitFor();
      assert.equal(await room.getAttribute("data-station"), "arcade");
      await useCabinetFace(bottom, false);
      await assertCoinUntouched();
      await page.mouse.move(32, 325);
      await page.mouse.down();
      await page.mouse.move(32, 230, { steps: 5 });
      await page.mouse.up();
      await page.locator('[data-room][data-station="overview"][data-settled="true"]').waitFor();
      await page.getByRole("button", { name: /^Arcade:/ }).click();
      await useCabinetFace(bottom, false);
      await assertCoinUntouched();
      await page.mouse.move(35, 350);
      await page.mouse.wheel(0, 120);
      await page.locator('[data-room][data-station="overview"][data-settled="true"]').waitFor();
      assert.equal(await page.locator("[data-room-panel=arcade] iframe").count(), 0);
      assert.deepEqual(realErrors(logs), []);
    } finally { await browser.close(); }
  });
}
