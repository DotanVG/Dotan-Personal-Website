import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, sleep, touchSession } from "./lib.mjs";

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
