// Man-cave v2 interactions (STEVE-SPEC): grabbable props, pendant lamps, the reset control,
// station hover glow, and the arcade cabinet mirroring a running game's input.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE, launch, realErrors, shot, sleep, touchSession } from "./lib.mjs";

const BRIDGE = readFileSync(new URL("../public/arcade-bridge.js", import.meta.url), "utf8");
const room = (page) => page.locator("[data-room]");
const reset = (page) => page.locator("[data-room-reset]");
const attr = (page, name) => room(page).getAttribute(`data-${name}`);
const at = (page, name) => page.evaluate((n) => window.__roomScreenOf(n), name);

async function waitForLiveFrameInput(target) {
  // Visibility can precede the new cross-origin frame's first stable input surface.
  // Wait for navigation and stable frames, then require exactly one real touch.
  await target.waitFor();
  await target.evaluate(async (element) => {
    const doc = element.ownerDocument;
    if (doc.readyState !== "complete") {
      await new Promise(resolve => doc.defaultView.addEventListener("load", resolve, { once: true }));
    }
    const win = doc.defaultView;
    let same = 0;
    let previous = "";
    while (same < 6) {
      await new Promise(resolve => win.requestAnimationFrame(resolve));
      const r = element.getBoundingClientRect();
      const fingerprint = [r.x, r.y, r.width, r.height, win.innerWidth, win.innerHeight].join();
      same = fingerprint === previous ? same + 1 : 0;
      previous = fingerprint;
    }
  });
}

async function openRoom(page) {
  // Every game origin answers with a stub that carries the real arcade bridge.
  await page.route(/https:\/\/((count-dawn|beat-em-pie|orbital-breach|dotkemon)\.vercel\.app|react-node-url-mdata-fetch-dotanv\.netlify\.app)\//, (route) =>
    route.fulfill({ contentType: "text/html", body: `<!doctype html><title>stub</title><body style="height:100vh;margin:0"><h1>game stub</h1><script>${BRIDGE}</script>` }),
  );
  await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]', { timeout: 60000 });
  await page.waitForFunction(() => typeof window.__roomScreenOf === "function");
}

async function drag(page, [x, y], [dx, dy], { steps = 12, hold = 0 } = {}) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps);
    await sleep(30);
  }
  if (hold) await sleep(hold);
  await page.mouse.up();
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("a dragged prop shows the reset control; reset brings it home and hides the control", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    assert.equal(await reset(page).getAttribute("data-room-reset"), "hidden", "no reset control in the initial room");
    const home = await at(page, "ball");
    // Framing may move the monitor, so prove the real projected surface can light first.
    const monitor = await at(page, "computer-monitor-face");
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
    await page.mouse.move(...await at(page, "computer-monitor-face"));
    await page.waitForFunction(() => window.__roomLighting("computer").beam > 0.9);
    await sleep(2500);
    const moved = await at(page, "ball");
    assert.ok(dist(home, moved) > 40, `the ball moved (${dist(home, moved).toFixed(0)} px)`);
    await page.waitForSelector('[data-room-reset="shown"]', { timeout: 5000 });
    assert.equal(await attr(page, "station"), "overview", "dragging never opens a station");
    assert.equal(await reset(page).locator("[data-room-reset-shine]").count(), 0, "reduced motion skips the shine layer");
    const box = await reset(page).boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, "44 px target");
    const action = await page.locator("[data-explore-header] [data-header-action]").boundingBox();
    const utility = await page.locator("[data-explore-header] [data-header-utility]").boundingBox();
    assert.ok(action && utility && action.x >= utility.x + utility.width, "rightmost header action slot");
    assert.ok(Math.abs(box.x - action.x) < 1 && Math.abs(box.y - action.y) < 1 &&
      box.x + box.width <= 1280 && box.y < 80, "reset fills the reserved top-right header slot");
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
    const [monitorX, monitorY] = await at(page, "computer-monitor-face");
    await atScene(monitorX, monitorY);
    await page.waitForSelector('[data-room][data-glow="computer"]');
    // Directly inspect cancellation of a ctrl-wheel without zooming the test browser.
    const uncancelled = await page.locator("[data-room-canvas] canvas").evaluate((canvas, [clientX,clientY]) =>
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 120, clientX, clientY })), [monitorX,monitorY],
    );
    assert.equal(uncancelled, true);
    assert.equal(await attr(page, "station"), "overview");
    // A tiny delta over a station is not a deliberate scroll: it neither enters nor is cancelled.
    const tinyUncancelled = await page.locator("[data-room-canvas] canvas").evaluate((canvas, [clientX,clientY]) =>
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -6, clientX, clientY })), [monitorX,monitorY],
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
          bubbles: true, cancelable: true, deltaY: input.deltaY, deltaX: input.deltaX, clientX: input.x, clientY: input.y,
        }));
      } finally {
        if (previous) Object.defineProperty(performance, "now", previous);
        else delete performance.now;
      }
    }, { now: t0 + offset, deltaY, deltaX, x: monitorX, y: monitorY });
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
    await atScene(22, 325);
    await page.mouse.wheel(0, 150);
    await waitStation("overview");
    await sleep(440);
    // Deliver the next wheel location without any pointer-move/hover event.
    await page.locator("[data-room-canvas] canvas").evaluate((canvas,[clientX,clientY]) => {
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -150, clientX, clientY }));
    }, await at(page, "computer-monitor-face"));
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
    const github = page.getByRole("tab", { name: "GitHub", exact: true });
    await github.click();
    const contents = page.getByRole("tabpanel", { name: "GitHub", exact: true });
    await contents.hover();
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => document.getElementById("desk-panel-github")?.scrollTop > 0);
    const scrollTop = await contents.evaluate((node) => node.scrollTop);
    await back.click();
    await page.getByRole("button", { name: "Overview", exact: true }).waitFor();
    const preview = page.locator("[data-desk-presentation=preview][data-desk-position=preview]");
    await preview.waitFor({ state: "visible" });
    assert.equal(await preview.locator("#desk-tab-github").getAttribute("aria-selected"), "true");
    assert.equal(await preview.locator("#desk-panel-github").evaluate((node) => node.scrollTop), scrollTop);
    assert.equal(await page.getByRole("tab", { name: "GitHub", exact: true }).count(), 0, "preview is not an interactive browser");
    await desk.click();
    await contents.waitFor();
    assert.equal(await github.getAttribute("aria-selected"), "true");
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

async function readyBoardBox(page) {
  // React mounts the panel before Three has projected it on the next frame.
  await page.waitForSelector('[data-room][data-station="whiteboard"][data-settled="true"]');
  await page.waitForFunction(() => {
    const r = document.querySelector('[data-room-panel="whiteboard"] [aria-label="Career timeline"]')?.getBoundingClientRect();
    return r && r.width > 100 && r.height > 80;
  }, null, { timeout: 15000 });
  const box = await page.getByLabel("Career timeline", { exact: true }).boundingBox();
  assert.ok(box && box.width > 100 && box.height > 80);
  return box;
}

function markerAt(page, x, y) {
  return page.waitForFunction(({ x, y }) => {
    const tip = document.querySelector("[data-marker-tip]");
    if (!tip) return false;
    const projected = new DOMPoint(0, 26).matrixTransform(tip.getScreenCTM());
    return Math.abs(projected.x - x) < 1 && Math.abs(projected.y - y) < 1;
  }, { x, y });
}

test("whiteboard marker stays visible while drawing, keeps three ink colors, and clears on Reset", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const whiteboard = page.getByRole("button", { name: /^Whiteboard:/ });
    const back = page.getByRole("button", { name: "Back", exact: true });
    const marker = page.getByRole("button", { name: "Whiteboard marker" });
    const ink = page.locator("[data-board-ink]");
    const strokes = page.locator("[data-board-stroke]");
    await whiteboard.click();
    await marker.waitFor({ state: "visible" });
    const r = await readyBoardBox(page);
    const [x, y] = [Math.round(r.x + r.width / 3), Math.round(r.y + r.height / 3)];
    await page.mouse.click(x, y);
    assert.equal(await strokes.count(), 0, "regular board click does not draw");
    await marker.click();
    assert.equal(await marker.getAttribute("aria-pressed"), "true");
    await drag(page, [x, y], [65, 20], { steps: 4 });
    await strokes.first().waitFor({ state: "attached" });
    assert.match(await strokes.first().getAttribute("d"), /^M.+L/);
    assert.equal(await strokes.first().getAttribute("stroke"), "#204ca0");
    const black = page.getByRole("button", { name: "Black ink" });
    await black.click();
    assert.equal(await black.getAttribute("aria-pressed"), "true");
    assert.equal(await marker.getAttribute("aria-pressed"), "true", "switch ink without returning the marker");
    await page.mouse.move(x, y + 70);
    await page.mouse.down();
    const heldMarker = page.locator("[data-marker-in-hand]");
    await heldMarker.waitFor({ state: "visible" });
    await markerAt(page, x, y + 70);
    assert.equal(await heldMarker.locator("[data-marker-tail]").evaluate((node) => getComputedStyle(node).animationName), "none", "reduced motion disables only the wiggle");
    await page.mouse.move(x + 40, y + 76);
    await markerAt(page, x + 40, y + 76);
    await page.mouse.up();
    assert.equal(await strokes.nth(1).getAttribute("stroke"), "#202127");
    const red = page.getByRole("button", { name: "Red ink" });
    await red.click();
    assert.equal(await red.getAttribute("aria-pressed"), "true");
    const cdp = await page.context().newCDPSession(page);
    try {
      const pen = (type, dx, button, buttons) => cdp.send("Input.dispatchMouseEvent", {
        type, x: x + dx, y: y + 36, button, buttons, pointerType: "pen",
        ...(type !== "mouseMoved" ? { clickCount: 1 } : {}),
      });
      await pen("mousePressed", 0, "left", 1);
      await pen("mouseMoved", 45, "none", 1);
      await pen("mouseReleased", 45, "left", 0);
      await page.waitForFunction(() => document.querySelectorAll("[data-board-stroke]").length === 3);
      assert.match(await strokes.last().getAttribute("d"), /^M.+L/);
      assert.equal(await strokes.last().getAttribute("stroke"), "#b52535");
    } finally {
      await cdp.detach();
    }
    assert.equal(await attr(page, "station"), "whiteboard");
    const before = await strokes.evaluateAll((nodes) => nodes.map((node) => [node.getAttribute("d"), node.getAttribute("stroke")]));
    await back.click();
    await page.waitForSelector('[data-room-reset="shown"]');
    await whiteboard.click();
    await ink.waitFor();
    assert.deepEqual(await strokes.evaluateAll((nodes) => nodes.map((node) => [node.getAttribute("d"), node.getAttribute("stroke")])), before);
    assert.equal(await marker.getAttribute("aria-pressed"), "false");
    await back.click();
    await reset(page).click();
    await page.waitForSelector('[data-room-reset="hidden"]', { state: "attached" });
    await whiteboard.click();
    await ink.waitFor();
    assert.equal(await strokes.count(), 0);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("whiteboard ink keeps its size and place when the board resizes", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).click();
    await page.getByRole("button", { name: "Whiteboard marker" }).click();
    const r = await readyBoardBox(page);
    await drag(page, [Math.round(r.x + r.width / 4), Math.round(r.y + r.height / 4)], [120, 60], { steps: 6 });
    const stroke = page.locator("[data-board-stroke]");
    await stroke.waitFor({ state: "attached" });
    // The stroke's size and its offset from the board's content corner, in CSS px.
    const measure = () => page.evaluate(() => {
      const path = document.querySelector("[data-board-stroke]").getBoundingClientRect();
      const svg = document.querySelector("[data-board-ink]").getBoundingClientRect();
      return { d: document.querySelector("[data-board-stroke]").getAttribute("d"), w: path.width, h: path.height, x: path.left - svg.left, y: path.top - svg.top, boardW: svg.width };
    });
    const before = await measure();
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForFunction((w) => Math.abs(document.querySelector("[data-board-ink]").getBoundingClientRect().width - w) > 20, before.boardW, { timeout: 15000 });
    const after = await measure();
    assert.equal(after.d, before.d, "the stored stroke does not change");
    for (const k of ["w", "h", "x", "y"]) assert.ok(Math.abs(after[k] - before[k]) < 1.5, k + " stays put: " + before[k] + " -> " + after[k]);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("whiteboard marker draws without a hold and wiggles only behind the tip", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "no-preference" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).tap();
    const marker = page.getByRole("button", { name: "Whiteboard marker" });
    assert.equal(await marker.getAttribute("data-marker-tray"), "holding");
    await marker.tap();
    assert.equal(await marker.getAttribute("data-marker-tray"), "empty");
    const board = page.getByLabel("Career timeline", { exact: true });
    const r = await readyBoardBox(page);
    const [x, y] = [Math.round(r.x + r.width / 3), Math.round(r.y + r.height / 3)];
    const before = await board.evaluate((node) => node.scrollTop);
    const t = await touchSession(page);
    await t.down(1, x, y);
    const heldMarker = page.locator("[data-marker-in-hand]");
    assert.equal(await heldMarker.getAttribute("data-writing"), "", "first touch immediately starts writing");
    await heldMarker.waitFor({ state: "visible" });
    await markerAt(page, x, y);
    const tail = heldMarker.locator("[data-marker-tail]");
    const tailFrames = await tail.evaluate((node) => {
      const animation = node.getAnimations()[0];
      animation.pause();
      return [0, 340].map((time) => { animation.currentTime = time; return getComputedStyle(node).transform; });
    });
    assert.notEqual(tailFrames[0], tailFrames[1], "the rear moves through two different angles");
    await markerAt(page, x, y);
    await t.move(1, x + 38, y + 20);
    await t.move(1, x + 50, y + 24);
    await markerAt(page, x + 50, y + 24);
    await t.up(1);
    await heldMarker.waitFor({ state: "hidden" });
    const stroke = page.locator("[data-board-stroke]");
    await stroke.waitFor({ state: "attached" });
    assert.match(await stroke.getAttribute("d"), /^M.+L/);
    assert.equal(await board.evaluate((node) => node.scrollTop), before);
    assert.equal(await attr(page, "station"), "whiteboard");
    await marker.tap();
    assert.equal(await marker.getAttribute("data-marker-tray"), "holding");
    assert.equal(await marker.getAttribute("aria-pressed"), "false");
    await page.getByRole("button", { name: "Back", exact: true }).tap();
    await page.waitForSelector('[data-room-reset="shown"]');
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("quick swipes draw with the marker picked up and scroll only after returning it", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).tap();
    const marker = page.getByRole("button", { name: "Whiteboard marker" });
    await marker.tap();
    assert.equal(await marker.getAttribute("data-marker-tray"), "empty");
    const board = page.getByLabel("Career timeline", { exact: true });
    const r = await readyBoardBox(page);
    assert.ok(await board.evaluate((node) => node.scrollHeight > node.clientHeight + 100), "the board is taller than its frame");
    const x = Math.round(r.x + r.width / 2);
    const y = Math.round(r.y + r.height * 0.8);
    const t = await touchSession(page);
    async function swipe(id) {
      await t.down(id, x, y);
      for (let i = 1; i <= 10; i++) {
        await t.move(id, x, y - i * 12);
        await sleep(16);
      }
      await t.up(id);
    }
    await swipe(1);
    assert.equal(await board.evaluate((node) => node.scrollTop), 0, "armed swipes never scroll the board");
    const stroke = page.locator("[data-board-stroke]");
    assert.match(await stroke.getAttribute("d"), /^M.+L/, "a quick swipe draws a continuous stroke");
    await marker.tap();
    await swipe(2);
    await page.waitForFunction(() => document.querySelector('[aria-label="Career timeline"]').scrollTop > 40, null, { timeout: 5000 });
    assert.equal(await stroke.count(), 1, "a swipe with the marker parked does not add ink");
    assert.equal(await marker.getAttribute("data-marker-tray"), "holding");
    assert.equal(await attr(page, "station"), "whiteboard");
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

    // Overview is also a camera-only reset while already viewing the room.
    // At this point the pan and zoom have both been changed by real touch input.
    await page.getByRole("button", { name: "Overview", exact: true }).tap();
    await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
    assert.ok(dist(initial, await cabinet()) < 2, "Overview restores the original centered wide camera");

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

for (const reducedMotion of ["reduce", "no-preference"]) {
  test(`Overview recenters immediately after pinch and retains station Back (${reducedMotion})`, { timeout: 180000 }, async () => {
    const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion });
    try {
      await openRoom(page);
      const t = await touchSession(page);
      const cabinet = () => at(page, "wheel-station-arcade");
      const initial = await cabinet();
      const tolerance = reducedMotion === "reduce" ? 2 : 20; // normal ambient drift is intentional
      for (const [a, b] of [[11, 12], [21, 22]]) {
        await t.down(a, 118, 470);
        await t.down(b, 272, 470);
        await t.move(a, 62, 470);
        await t.move(b, 328, 470);
        await page.waitForFunction((x) => window.__roomScreenOf("wheel-station-arcade")[0] < x - 65, initial[0]);
        await t.up(a);
        await t.up(b);
        await page.getByRole("button", { name: "Overview", exact: true }).tap();
        await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
        assert.ok(dist(initial, await cabinet()) < tolerance, "camera returns to its centered wide position");
      }
      await page.getByRole("button", { name: /^Whiteboard/ }).tap();
      await page.waitForSelector('[data-room][data-station="whiteboard"][data-settled="true"]');
      await page.getByRole("button", { name: "Back", exact: true }).tap();
      await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
      assert.ok(dist(initial, await cabinet()) < tolerance, "Back retains the default overview camera");
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  });
}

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

test("computer opens a public GitHub repo and external project inside its screen first", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, touch: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Computer:/ }).tap();
    await page.getByRole("tab", { name: "GitHub", exact: true }).tap();
    const repo = page.getByRole("region", { name: "Top repositories" }).getByRole("button").first();
    const name = (await repo.innerText()).trim();
    const pages = page.context().pages().length;
    await repo.press("Enter");
    const detail = page.locator("[data-desk-detail]");
    await detail.getByRole("heading", { name, exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement?.matches("[data-desk-detail] h3"));
    assert.match(await detail.getByRole("link", {name: /Open original/}).getAttribute("href"), /^https:\/\/github\.com\/DotanVG\//);
    assert.equal(page.context().pages().length, pages, "browsing the repository does not open another tab");
    await page.getByRole("button", { name: "Back to list", exact: true }).press("Enter");
    await repo.waitFor();
    await page.waitForFunction((n) => document.activeElement?.textContent?.trim() === n, name);
    await page.getByRole("tab", { name: "Projects", exact: true }).tap();
    const project = page.getByRole("button", { name: "View project", exact: true }).first();
    const projectAddress = await project.getAttribute("data-desk-source");
    await project.press("Enter");
    await detail.getByRole("link", {name: /Open original/}).waitFor();
    assert.equal(page.context().pages().length, pages, "browsing an external project stays in the desk");
    await page.waitForFunction(() => document.activeElement?.matches("[data-desk-detail] h3"));
    await page.getByRole("button", { name: "Back to list", exact: true }).press("Enter");
    await page.waitForFunction((url) => document.activeElement?.getAttribute("data-desk-source") === url, projectAddress);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

for (const browserName of ["chromium", "webkit"]) test(`native desk formats a real GitHub README with confined media (${browserName})`, { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, touch: true, reducedMotion: "reduce", browserName });
  try {
    const remote = [];
    page.on("request", (request) => {
      if (/^https:\/\/([a-z.]+\.)?(?:github(?:usercontent)?\.com|shields\.io)\//i.test(request.url())) remote.push(request.url());
    });
    await openRoom(page);
    await page.getByRole("button", { name: /^Computer:/ }).tap();
    await page.getByRole("tab", { name: "GitHub", exact: true }).tap();
    await page.getByRole("region", { name: "Top repositories" }).getByRole("button", { name: "video-director-skill", exact: true }).press("Enter");
    const readme = page.locator('[data-desk-readme="video-director-skill"]');
    await readme.getByRole("heading", { name: "README", exact: true }).waitFor();
    await readme.getByRole("heading", { name: /Video Director/i, level: 5 }).waitFor();
    await readme.getByRole("table").first().getByRole("cell", { name: /Directs/i }).waitFor();
    const docs = readme.getByRole("link", { name: "Claude Code Skill", exact: true });
    assert.equal(await docs.getAttribute("href"), "https://docs.claude.com/en/docs/claude-code/skills");
    assert.equal(await docs.getAttribute("target"), "_blank");
    assert.match(await docs.getAttribute("rel"), /noopener/);
    const gif = readme.getByRole("img", { name: /16:9 example: kinetic hook/ });
    await gif.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const img = document.querySelector('[data-desk-readme] img[src$="/trailer-16x9.gif"]');
      return img && img.complete && img.naturalWidth > 0;
    }, null, { timeout: 30000 });
    const activeDesk = page.locator('[data-room-panel="computer"][data-desk-position="active"]');
    for (const [width, height, orientation] of [[390, 844, "portrait"], [844, 390, "landscape"]]) {
      if (width !== 390) await page.setViewportSize({ width, height });
      // The DOM is intentionally retained during orientation changes. Wait for the
      // projected desktop to catch up, not just for the README nodes to still exist.
      await activeDesk.and(page.locator(`[data-desk-orientation="${orientation}"]`)).waitFor();
      const text = readme.getByText(/HyperFrames/i).first();
      await text.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => {
        const desk = document.querySelector('[data-room-panel="computer"][data-desk-position="active"]');
        const article = desk?.querySelector('[data-desk-readme]');
        const panel = article?.closest('[role="tabpanel"]');
        const img = article?.querySelector('img[src$="/trailer-16x9.gif"]');
        return !!panel && !!img && /HyperFrames/i.test(article.innerText)
          && img.getBoundingClientRect().width <= article.getBoundingClientRect().width
          && panel.scrollWidth <= panel.clientWidth + 1;
      });
    }
    const widths = await readme.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    assert.ok(widths[0] <= widths[1] + 1, "scrollable tables stay inside the computer preview");
    assert.equal(await readme.locator("iframe, script").count(), 0);
    await page.getByRole("button", { name: "Back", exact: true }).tap();
    const monitor = page.locator("[data-desk-presentation=preview][data-desk-position=preview]");
    await monitor.waitFor({ state: "visible" });
    assert.equal(await monitor.locator('[data-desk-readme="video-director-skill"] table').count() > 0, true);
    await page.getByRole("button", { name: /^Computer:/ }).tap();
    await readme.getByRole("heading", { name: /Video Director/i, level: 5 }).waitFor();
    await page.getByRole("tab", { name: "Projects", exact: true }).tap();
    await page.locator('button[data-desk-source="https://github.com/DotanVG/video-director-skill"]').tap();
    await readme.getByRole("table").first().getByRole("cell", { name: /Directs/i }).waitFor();
    assert.ok(remote.length > 0 && remote.every((url) => /^https:\/\/raw\.githubusercontent\.com\/DotanVG\/video-director-skill\/HEAD\/examples\/[\w-]+\.gif$/i.test(url)),
      "only the current repository’s original GIF media is fetched, never README data or third-party badges");
    await page.getByRole("tab", { name: "LinkedIn", exact: true }).tap();
    await page.getByText("Portfolio view", { exact: false }).waitFor();
    assert.match(await page.getByRole("link", { name: /View on LinkedIn/ }).getAttribute("href"), /^https:\/\/(www\.)?linkedin\.com\//);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("GitHub profile fits the actual computer screen across orientation and desktop", { timeout: 240000 }, async () => {
  for (const browserName of ["chromium", "webkit"]) {
    const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce", browserName });
    try {
      await openRoom(page);
      await page.getByRole("button", { name: /^Computer:/ }).tap();
      const tab = page.getByRole("tab", { name: "GitHub", exact: true });
      await tab.tap();
      const card = page.locator("[data-github-profile]");
      const check = async (width, height) => {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(({ width, height }) => {
          const panel = document.querySelector('[data-room-panel="computer"]');
          const el = panel?.querySelector("[data-github-profile]");
          if (!panel || !el || panel.dataset.deskOrientation !== (height > width ? "portrait" : "landscape")) return false;
          const r = panel.getBoundingClientRect();
          return window.innerWidth === width && r.width > 100 && r.right <= width - 7 && r.bottom < height &&
            (width !== 1280 || r.width >= 520);
        }, { width, height });
        const geometry = await card.evaluate((el) => {
          const panel = el.closest('[data-room-panel="computer"]');
          const tab = el.closest('[role="tabpanel"]');
          const box = (x) => x.getBoundingClientRect().toJSON();
          const stats = el.querySelector("ul");
          const avatar = el.querySelector("[data-github-avatar]");
          const identity = el.querySelector("[data-github-identity]");
          const action = el.querySelector("a");
          return { card: box(el), panel: box(panel), tabWidth: tab.clientWidth, tabScrollWidth: tab.scrollWidth,
            avatar: box(avatar), identity: box(identity), stats: box(stats), action: box(action),
            statsOnOneLine: Array.from(stats.children, (li) => li.clientHeight <= parseFloat(getComputedStyle(li).lineHeight) + 1),
          };
        });
        const { card: frame, panel, avatar, identity, stats, action, tabWidth, tabScrollWidth, statsOnOneLine } = geometry;
        assert.equal(await tab.getAttribute("aria-selected"), "true");
        assert.equal(statsOnOneLine.length, 3);
        assert.ok(statsOnOneLine.every(Boolean), `${browserName} ${width}x${height}: counts and labels are never split`);
        assert.ok(tabScrollWidth <= tabWidth + 1, "there's no side scrolling");
        for (const part of [avatar, identity, stats, action]) {
          assert.ok(part.left >= frame.left && part.right <= frame.right + 1, "profile elements stay inside the card");
        }
        assert.ok(action.height >= 43.5 && identity.left >= avatar.right, `${browserName} ${width}x${height}: the action height is ${action.height}, avatar ends at ${avatar.right}, identity starts at ${identity.left}`);
        if (panel.width < 520) {
          assert.ok(stats.top >= identity.bottom && action.top >= stats.bottom, "compact layout places the action below the full-width stats");
          assert.ok(stats.left < identity.left && stats.width > identity.width, "compact stats can use the full row");
        } else {
          assert.ok(action.left >= identity.right && action.left >= stats.right, "wide panels keep the action in its own column");
        }
        if (width === 390) assert.ok(panel.width < 520, "portrait exercises the compact layout");
        if (width === 1280) assert.ok(panel.width >= 520, "desktop exercises the wide layout");
        const link = card.getByRole("link", { name: /Open on GitHub/ });
        assert.equal(await link.getAttribute("target"), "_blank");
        assert.match(await link.getAttribute("href"), /^https:\/\/github\.com\/DotanVG\/?$/);
        await shot(page, `room-github-profile-${browserName}-${width}x${height}`);
      };
      await check(390, 844);
      await check(844, 390);
      await check(1280, 800);
      await check(390, 844);
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  }
});


test("native screen content respects rendered depth on both stations", { timeout: 240000 }, async () => {
  for (const browserName of ["chromium", "webkit"]) {
    const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce", browserName });
    try {
      await openRoom(page);
      await page.route("https://count-dawn.vercel.app/**", (r) => r.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta name="viewport" content="width=device-width"><body style="background:#15c450"><button onclick="this.textContent=1">0</button></body>',
      }));
      let deskLoads = 0;
      await page.route("https://react-node-url-mdata-fetch-dotanv.netlify.app/**", (r) => {
        deskLoads += 1;
        return r.fulfill({ contentType: "text/html",
          body: '<!doctype html><meta name="viewport" content="width=device-width"><body style="height:1800px"><button onclick="this.textContent=1">0</button></body>',
        });
      });
      const place = (kind, placement) => page.evaluate(async ([kind, placement]) => {
        window.__roomScreenDepth(kind, placement);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, [kind, placement]);
      const canvasAlpha = (at) => page.evaluate((at) => {
        const canvas = document.querySelector("[data-room-canvas] canvas");
        const gl = canvas.getContext("webgl2");
        const rgba = new Uint8Array(4);
        gl.readPixels(Math.round(at[0] * canvas.width / canvas.clientWidth),
          canvas.height - Math.round(at[1] * canvas.height / canvas.clientHeight) - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return rgba[3];
      }, at);
      const deskFrame = page.locator("[data-desk-presentation] iframe");
      let deskNode;
      for (const kind of ["computer", "arcade"]) {
        if (kind === "arcade") await page.setViewportSize({ width: 844, height: 390 });
        await page.getByRole("button", { name: new RegExp("^" + kind + ":", "i") }).tap();
        const panel = page.locator('[data-room-panel="' + kind + '"]');
        let frame = panel;
        let game;
        if (kind === "arcade") {
          await page.getByRole("option", { name: "Count Dawn", exact: true }).tap();
          frame = panel.locator("iframe");
          game = frame.contentFrame();
          await game.getByRole("button", { name: "0", exact: true }).waitFor();
        } else {
          await panel.getByRole("tab", { name: "Projects", exact: true }).waitFor();
        }
        await frame.waitFor();
        // Use the same world ray throughout: the ball projects at the same
        // point and only its depth changes relative to opaque WebGL pixels.
        await place(kind, "front");
        const point = await at(page, "ball");
        const front = await canvasAlpha(point);
        if (kind === "computer" || browserName === "chromium") {
          // Windows headless WebKit renders/readPixels correctly after a virtual rotation,
          // but drops WebGL in screenshots (also reproduced on the unchanged baseline).
          await shot(page, "screen-depth-front-" + kind + "-" + browserName);
        }
        if (game) {
          await game.getByRole("button", { name: "0", exact: true }).tap();
          await game.getByRole("button", { name: "1", exact: true }).waitFor();
        } else {
          const github = panel.getByRole("tab", { name: "GitHub", exact: true });
          await github.tap();
          assert.equal(await github.getAttribute("aria-selected"), "true");
          await panel.getByRole("tab", { name: "Projects", exact: true }).tap();
        }
        await place(kind, "back");
        const behind = await canvasAlpha(point);
        await place(kind, "home");
        assert.ok(front >= 245, browserName + " " + kind + " ball should obscure the live screen: " + front);
        assert.ok(behind < 64, browserName + " " + kind + " ball behind the screen should not obscure it: " + behind);
        if (game) {
          const r = await frame.boundingBox();
          assert.ok(r.width >= 400 && r.height >= 200);
          for (const x of [0.03, 0.97]) {
            assert.ok(await canvasAlpha([r.x + r.width * x, r.y + r.height * 0.9]) < 64,
              browserName + " short-landscape game content must be visible up to its margins");
          }
          await page.getByRole("button", { name: "Back", exact: true }).tap(); // game → Overview
          await page.locator("[data-desk-presentation=preview][data-desk-position=preview] iframe").waitFor();
          await page.getByRole("button", { name: /^Computer:/ }).tap();
          await deskFrame.contentFrame().getByRole("button", { name: "1", exact: true }).waitFor();
          assert.equal(await deskFrame.evaluate((node, before) => node === before, deskNode), true);
          assert.equal(deskLoads, 1, "visiting the Arcade never reloads the live project");
        } else {
          await panel.getByRole("button", { name: "Open project", exact: true }).tap();
          const liveButton = deskFrame.contentFrame().getByRole("button", { name: "0", exact: true });
          await waitForLiveFrameInput(liveButton);
          await liveButton.tap();
          await deskFrame.contentFrame().getByRole("button", { name: "1", exact: true }).waitFor();
          deskNode = await deskFrame.elementHandle();
        }
      }
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  }
});

test("computer shows idle artwork and opens the workspace in one tap", { timeout: 240000 }, async () => {
  for (const browserName of ["chromium", "webkit"]) {
    const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce", browserName });
    try {
      await openRoom(page);
      const desk = page.getByRole("button", { name: /^Computer:/ });
      const overview = page.locator("[data-desk-presentation=preview][data-desk-position=preview]");
      const panel = page.locator('[data-room-panel="computer"]');
      const welcome = overview.locator("[data-desk-welcome]");
      await welcome.waitFor();
      assert.equal(await overview.getAttribute("inert"), "");
      assert.equal(await welcome.locator("button,iframe,input,form").count(), 0, "the idle monitor mounts local artwork, not a login");
      assert.equal(await welcome.locator("h2").textContent(), "Dotan Veretzky");
      const avatar = welcome.locator("img");
      await avatar.evaluate((element) => element.decode());
      assert.equal(await avatar.evaluate((el) => getComputedStyle(el).borderRadius), "50%");
      assert.equal(await welcome.evaluate((el) => el.clientHeight > el.clientWidth), true);
      await shot(page, `room-desk-welcome-${browserName}-portrait`);
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForFunction(() => {
        const el = document.querySelector("[data-desk-welcome]");
        const box = el?.getBoundingClientRect();
        return !!el && el.clientWidth > el.clientHeight && !!box && box.bottom < innerHeight - 55;
      });
      await shot(page, `room-desk-welcome-${browserName}-landscape`);
      await desk.tap();
      const projects = page.getByRole("tab", { name: "Projects", exact: true });
      await projects.waitFor();
      await page.waitForFunction(() => document.activeElement?.id === "desk-tab-projects");
      assert.equal(await panel.locator("[data-desk-welcome]").count(), 0);
      // Focus is set in React; the projection marks orientation on the next render frame.
      await page.waitForFunction(() => document.querySelector('[data-room-panel="computer"]')?.dataset.deskOrientation === "landscape");
      assert.equal(await panel.getAttribute("data-desk-orientation"), "landscape");
      const github = page.getByRole("tab", { name: "GitHub", exact: true });
      await github.tap();
      const back = page.getByRole("button", { name: "Back", exact: true });
      await back.tap();
      await overview.locator("#desk-tab-github").waitFor();
      assert.equal(await overview.locator("#desk-tab-github").getAttribute("aria-selected"), "true");
      await page.setViewportSize({ width: 390, height: 844 });
      await desk.tap();
      await github.waitFor();
      assert.equal(await github.getAttribute("aria-selected"), "true");
      await page.waitForFunction(() => document.querySelector('[data-room-panel="computer"]')?.dataset.deskOrientation === "portrait");
      assert.equal(await panel.locator("[data-desk-welcome]").count(), 0);
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  }
});

test("computer resets its workspace after Reset room", { timeout: 240000 }, async () => {
  const { browser, page } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const desk = page.getByRole("button", { name: /^Computer:/ });
    await desk.click();
    await page.getByRole("tab", { name: "GitHub", exact: true }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
    await drag(page, await at(page, "ball"), [220, -40]);
    await page.waitForSelector('[data-room-reset="shown"]');
    await page.getByRole("button", { name: "Reset room", exact: true }).click();
    await page.locator("[data-desk-presentation=preview] [data-desk-welcome]").waitFor();
    await desk.click();
    assert.equal(await page.getByRole("tab", { name: "Projects", exact: true }).getAttribute("aria-selected"), "true");
  } finally {
    await browser.close();
  }
});

test("phone computer screen pivots and keeps its desktop tab on rotation", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, touch: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Computer:/ }).tap();
    const panel = page.locator('[data-room-panel="computer"]');
    const selected = page.getByRole("tab", { name: "GitHub", exact: true });
    await selected.tap();
    async function check(orientation, width, height, dock) {
      await page.waitForFunction(({ o, w, h, d }) => {
        const el = document.querySelector('[data-room-panel="computer"]');
        if (!el || el.dataset.deskOrientation !== o) return false;
        const r = el.getBoundingClientRect();
        return r.width > 100 && r.height > 100 && r.left >= 7 && r.right <= w - 7 &&
          r.top >= 11 && r.bottom <= h - d + 1 && (o === "portrait" ? r.height > r.width : r.width > r.height);
      }, { o: orientation, w: width, h: height, d: dock });
      assert.equal(await selected.getAttribute("aria-selected"), "true");
      assert.equal(await panel.getByRole("tabpanel", { name: "GitHub", exact: true }).count(), 1);
    }
    await check("portrait", 390, 844, 84);
    await page.setViewportSize({ width: 844, height: 390 });
    await check("landscape", 844, 390, 60);
    await page.setViewportSize({ width: 390, height: 844 });
    await check("portrait", 390, 844, 84);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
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

for (const { width, height, browserName, mobile } of [
  { width: 390, height: 844, browserName: "webkit", mobile: true },
  { width: 844, height: 390, browserName: "chromium", mobile: true },
  { width: 1280, height: 800, browserName: "chromium", mobile: false },
]) {
  test(`Computer tabs and Whiteboard tools stay reachable without the Explore header at ${width}x${height}`, { timeout: 120000 }, async () => {
    const { browser, page } = await launch({ width, height, browserName, mobile, reducedMotion: "reduce" });
    try {
      await openRoom(page);
      const header = page.locator("[data-explore-header]");
      const mode = page.getByRole("group", { name: "Site mode" });
      const nav = page.getByRole("navigation", { name: "Room stations" });
      const activate = (el) => mobile ? el.tap() : el.click();
      await mode.waitFor();
      await activate(nav.getByRole("button", { name: /^Computer/ }));
      await page.locator('[data-room][data-station="computer"][data-settled="true"]').waitFor();
      await header.waitFor({ state: "hidden" });
      assert.equal(await header.getAttribute("aria-hidden"), "true");
      assert.equal(await header.evaluate((element) => element.inert), true);
      assert.equal(await mode.count(), 0);
      for (const name of ["LinkedIn", "Projects"]) {
        const tab = page.getByRole("tab", { name, exact: true });
        await activate(tab);
        await page.waitForFunction((text) => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
          .some((element) => element.textContent.trim() === text), name);
      }
      await activate(nav.getByRole("button", { name: "Back", exact: true }));
      await mode.waitFor();
      assert.equal(await header.evaluate((element) => element.inert), false);
      await activate(nav.getByRole("button", { name: /^Whiteboard/ }));
      await page.locator('[data-room][data-station="whiteboard"][data-settled="true"]').waitFor();
      await header.waitFor({ state: "hidden" });
      assert.equal(await header.getAttribute("aria-hidden"), "true");
      assert.equal(await mode.count(), 0);
      const marker = page.getByRole("button", { name: "Whiteboard marker" });
      await activate(marker);
      assert.equal(await marker.getAttribute("aria-pressed"), "true");
      await activate(nav.getByRole("button", { name: "Back", exact: true }));
      await mode.waitFor();
      assert.equal(await header.evaluate((element) => element.inert), false);
    } finally { await browser.close(); }
  });
}

for (const mobile of [true, false]) {
  test(`deep zoom unlocks vertical and horizontal room tilt via ${mobile ? "touch" : "mouse"}`, { timeout: 120000 }, async () => {
    const width = mobile ? 390 : 1280, height = mobile ? 844 : 800;
    const { browser, page, logs } = await launch({ width, height, mobile, reducedMotion: "reduce" });
    try {
      await openRoom(page);
      const cabinet = () => at(page, "wheel-station-arcade");
      const initial = await cabinet();
      const t = mobile ? await touchSession(page) : null;
      if (t) {
        // A long pinch reaches beyond the former 1.65x limit.
        await t.down(11, 155, 470); await t.down(12, 235, 470);
        await t.move(11, 25, 470); await t.move(12, 365, 470);
        await t.up(11); await t.up(12);
      } else {
        await page.mouse.move(25, 325);
        await page.keyboard.down("Shift"); await page.mouse.wheel(0, -1000); await page.keyboard.up("Shift");
      }
      await page.waitForFunction((x) => window.__roomScreenOf("wheel-station-arcade")[0] < x - 150, initial[0]);
      const zoomed = await cabinet();
      const x = mobile ? 45 : 140, y = mobile ? 240 : 220;
      if (t) {
        await t.down(13, x, y); await t.move(13, x, y + 20); await t.move(13, x, y + 130); await t.up(13);
      } else {
        await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 20); await page.mouse.move(x, y + 130, { steps: 5 }); await page.mouse.up();
      }
      await page.waitForFunction((y) => Math.abs(window.__roomScreenOf("wheel-station-arcade")[1] - y) > 30, zoomed[1]);
      const tilted = await cabinet();
      if (t) {
        await t.down(14, x, y); await t.move(14, x + 20, y); await t.move(14, x + 140, y); await t.up(14);
      } else {
        await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 20, y); await page.mouse.move(x + 140, y, { steps: 5 }); await page.mouse.up();
      }
      await page.waitForFunction((x) => Math.abs(window.__roomScreenOf("wheel-station-arcade")[0] - x) > 30, tilted[0]);
      assert.equal(await attr(page, "station"), "overview");
      const overview = page.getByRole("button", { name: "Overview", exact: true });
      if (t) await overview.tap(); else await overview.click();
      await page.waitForSelector('[data-room][data-station="overview"][data-settled="true"]');
      assert.ok(dist(initial, await cabinet()) < 2, "Overview snaps to initial wide view on both axes");
      assert.deepEqual(realErrors(logs), []);
    } finally { await browser.close(); }
  });
}
