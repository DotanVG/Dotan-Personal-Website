import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, shot, sleep, touchSession } from "./lib.mjs";
import { room, openRoom } from "./room-interact-lib.mjs";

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

test("cabinet mirrors resolved controls from the active game frame and clears a lost release", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 844, height: 390, touch: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const parentOrigin = JSON.stringify(new URL(BASE).origin);
    await page.route("https://count-dawn.vercel.app/**", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><button id="hold">Move up and press B</button><script>
        function controls(y,buttons){parent.postMessage({type:"dv-arcade",v:1,kind:"controls",x:0,y,buttons},${parentOrigin})}
        let heartbeat;
        window.wire = [];
        addEventListener("message", e => {
          if(e.source!==parent || e.origin!==${parentOrigin} || e.data?.type!=="dv-arcade" || e.data.v!==1) return;
          if(e.data.kind==="input-probe") parent.postMessage({type:"dv-arcade",v:1,kind:"input-ready",nonce:e.data.nonce},${parentOrigin});
          if(e.data.kind==="input-state") window.wire.push(e.data.buttons);
        });
        const hold = document.getElementById("hold");
        hold.addEventListener("click", () => {
          if (heartbeat !== undefined) return;
          controls(1,2);
          heartbeat = setInterval(() => controls(1,2), 100);
        });
        // Simulate a lost release: stop input packets without sending neutral.
        hold.addEventListener("fixture:lose-release", () => clearInterval(heartbeat));
      </script>`,
    }));
    await page.getByRole("button", { name: /^Arcade:/ }).tap();
    await page.getByRole("option", { name: "Count Dawn", exact: true }).tap();
    const frame = page.frameLocator('[data-room-panel="arcade"] iframe');
    const hold = frame.getByRole("button", {name:"Move up and press B"});
    await hold.tap();
    // A slow runner must still observe held input before testing the watchdog.
    await page.waitForFunction(() => window.__roomArcade().y === 1 && window.__roomArcade().buttons === 2);
    await hold.dispatchEvent("fixture:lose-release");
    await page.waitForFunction(() => window.__roomArcade().y === 0 && window.__roomArcade().buttons === 0);
    const actions = page.locator('[data-room-panel="arcade"] [data-play-button]');
    await actions.last().waitFor();
    assert.equal(await actions.count(), 4);
    const touch = await touchSession(page);
    const wire = () => frame.locator("body").evaluate(() => window.wire);
    for (const [i, expected] of [1, 2, 4, 1].entries()) {
      const action = actions.nth(i);
      const at = await action.evaluate((button) => {
        const r = button.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        return { x, y, reachable: document.elementFromPoint(x, y) === button };
      });
      assert.equal(at.reachable, true, "button center is not covered by the game, header, or station dock");
      await touch.down(i + 1, at.x, at.y);
      const waitWire = async (mask) => {
        const deadline = Date.now() + 6000;
        while ((await wire()).at(-1) !== mask) {
          if (Date.now() > deadline) assert.fail(`cabinet packet ${mask} did not reach the iframe`);
          await sleep(20);
        }
      };
      await waitWire(expected);
      await touch.up(i + 1);
      await waitWire(0);
      assert.equal(await page.locator('[data-room-panel="arcade"] iframe').count(), 1, "press does not navigate away from the game");
    }
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

// The cabinet owns the viewport in both its picker and game, but Back is still usable.
test("Arcade hides the whole Explore header until returning to an ordinary room view", { timeout: 120000 }, async () => {
  const { browser, page, logs } = await launch({ width: 844, height: 390, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const header = page.locator("[data-explore-header]");
    const mode = page.getByRole("group", { name: "Site mode" });
    const nav = page.getByRole("navigation", { name: "Room stations" });
    const panel = page.locator('[data-room-panel="arcade"]');
    const sound = page.getByRole("switch", { name: "Room sound", exact: true });
    const modeCenter = await mode.boundingBox();
    assert.ok(modeCenter);
    async function hiddenHeader() {
      await header.waitFor({ state: "hidden" });
      assert.equal(await header.getAttribute("aria-hidden"), "true");
      assert.equal(await header.evaluate((el) => el.inert), true);
      assert.equal(await mode.count(), 0, "mode buttons must not be exposed to assistive tech");
      assert.equal(await sound.count(), 0);
      assert.equal(await page.evaluate(({x,y,width,height}) =>
        Boolean(document.elementFromPoint(x + width/2, y + height/2)?.closest("[data-explore-header]")), modeCenter), false);
      await nav.getByRole("button", { name: "Back", exact: true }).waitFor();
    }
    await sound.waitFor();
    await nav.getByRole("button", { name: /^Arcade/ }).tap();
    await hiddenHeader();
    const tile = panel.getByRole("option", { name: /Dotkemon/ });
    await tile.tap();
    await page.frameLocator('iframe[title^="Dotkemon"]').locator("h1").waitFor();
    await hiddenHeader();
    await panel.getByRole("button", { name: "Close game and go back to the game list" }).tap();
    await tile.waitFor();
    await hiddenHeader();
    await nav.getByRole("button", { name: "Back", exact: true }).tap();
    await mode.waitFor();
    await sound.waitFor();
    assert.equal(await header.evaluate((el) => el.inert), false);
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});
