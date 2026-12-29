import { test } from "node:test";
import assert from "node:assert/strict";
import { launch, realErrors, sleep, touchSession } from "./lib.mjs";
import { openRoom, drag, attr, reset } from "./room-interaction-helpers.mjs";

async function readyBoardBox(page) {
  // Controls mount one frame before the real surface projection is known.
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

// Hosted SwiftShader can spend over 210s on the three strokes and reopening the board.
// Leave room for the final Back ΓåÆ Reset ΓåÆ reopen sequence; per-action waits stay bounded.
test("whiteboard marker stays visible while drawing, keeps three ink colors, and clears on Reset", { timeout: 330000 }, async (context) => {
  const started = performance.now();
  const phase = (label) => context.diagnostic(`whiteboard +${Math.round(performance.now() - started)}ms: ${label}`);
  const { close, page, logs } = await launch({ signal: context.signal, width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    phase("room settled");
    const whiteboard = page.getByRole("button", { name: /^Whiteboard:/ });
    const back = page.getByRole("button", { name: "Back", exact: true });
    const marker = page.getByRole("button", { name: "Whiteboard marker" });
    const ink = page.locator("[data-board-ink]");
    const strokes = page.locator("[data-board-stroke]");
    await whiteboard.click();
    await marker.waitFor({ state: "visible" });
    const r = await readyBoardBox(page);
    phase("board ready");
    const [x, y] = [Math.round(r.x + r.width * .50), Math.round(r.y + r.height / 3)];
    await page.mouse.click(x, y);
    assert.equal(await strokes.count(), 0, "regular board click does not draw");
    await marker.click();
    assert.equal(await marker.getAttribute("aria-pressed"), "true");
    await drag(page, [x, y], [65, 20], { steps: 4 });
    await strokes.first().waitFor({ state: "attached" });
    assert.match(await strokes.first().getAttribute("d"), /^M.+L/);
    assert.equal(await strokes.first().getAttribute("stroke"), "#204ca0");
    phase("blue mouse stroke");
    const black = page.locator('button[data-physical-marker="black"]');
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
    phase("black marker tracking and stroke");
    const red = page.locator('button[data-physical-marker="red"]');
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
    phase("red pen stroke");
    const before = await strokes.evaluateAll((nodes) => nodes.map((node) => [node.getAttribute("d"), node.getAttribute("stroke")]));
    await back.click();
    await page.waitForSelector('[data-room-reset="shown"]');
    await whiteboard.click();
    await ink.waitFor();
    assert.deepEqual(await strokes.evaluateAll((nodes) => nodes.map((node) => [node.getAttribute("d"), node.getAttribute("stroke")])), before);
    assert.equal(await marker.getAttribute("aria-pressed"), "false");
    phase("three colors persisted after return");
    await back.click();
    await reset(page).click();
    await page.waitForSelector('[data-room-reset="hidden"]', { state: "attached" });
    await whiteboard.click();
    await ink.waitFor();
    assert.equal(await strokes.count(), 0);
    assert.equal(await page.locator("[data-board-dock-frame], [data-board-return-cue]").count(), 0);
    phase("Reset cleared ink");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

test("whiteboard ink keeps its size and place when the board resizes", { timeout: 240000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).click();
    await page.getByRole("button", { name: "Whiteboard marker" }).click();
    const r = await readyBoardBox(page);
    await drag(page, [Math.round(r.x + r.width / 4), Math.round(r.y + r.height / 4)], [120, 60], { steps: 6 });
    const stroke = page.locator("[data-board-stroke]");
    await stroke.waitFor({ state: "attached" });
    // The ink belongs to the board coordinates, so it scales with the physical surface.
    const measure = () => page.evaluate(() => {
      const path = document.querySelector("[data-board-stroke]").getBoundingClientRect();
      const svg = document.querySelector("[data-board-ink]").getBoundingClientRect();
      return { d: document.querySelector("[data-board-stroke]").getAttribute("d"), w: path.width, h: path.height, x: path.left - svg.left, y: path.top - svg.top, boardW: svg.width, boardH: svg.height };
    });
    const before = await measure();
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForFunction((w) => Math.abs(document.querySelector("[data-board-ink]").getBoundingClientRect().width - w) > 20, before.boardW, { timeout: 15000 });
    const after = await measure();
    assert.equal(after.d, before.d, "the stored stroke does not change");
    for (const [k, axis] of [["w", "boardW"], ["h", "boardH"], ["x", "boardW"], ["y", "boardH"]]) assert.ok(Math.abs(after[k] / after[axis] - before[k] / before[axis]) < .01, k + " stays put on the physical board");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

test("whiteboard marker draws without a hold and wiggles only behind the tip", { timeout: 240000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 390, height: 844, mobile: true, reducedMotion: "no-preference" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).tap();
    const marker = page.getByRole("button", { name: "Whiteboard marker" });
    assert.equal(await marker.getAttribute("data-marker-tray"), "holding");
    await marker.tap();
    assert.equal(await marker.getAttribute("data-marker-tray"), "empty");
    const board = page.getByLabel("Career timeline", { exact: true });
    const r = await readyBoardBox(page);
    const [x, y] = [Math.round(r.x + r.width * .50), Math.round(r.y + r.height / 3)];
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
    await close();
  }
});

test("quick swipes draw only with a held marker and never scroll a physical board", { timeout: 240000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).tap();
    const marker = page.getByRole("button", { name: "Whiteboard marker" });
    await marker.tap();
    assert.equal(await marker.getAttribute("data-marker-tray"), "empty");
    const board = page.getByLabel("Career timeline", { exact: true });
    const r = await readyBoardBox(page);
    assert.ok(await board.evaluate((node) => node.scrollHeight <= node.clientHeight + 1), "there is no scrolling replacement panel");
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
    const frontInk = await stroke.getAttribute("d");
    assert.match(frontInk, /^M.+L/, "a quick swipe draws a continuous stroke");
    await marker.tap();
    await swipe(2);
    const rear = page.getByLabel("Free drawing board", { exact: true });
    assert.equal(await rear.evaluate((node) => node.scrollTop), 0, "the physical board does not scroll after the marker is parked");
    assert.equal(await stroke.count(), 0, "a swipe with the marker parked turns the board without adding ink");
    await page.getByRole("button", { name: "Return to front from right edge" }).tap();
    assert.equal(await stroke.count(), 1);
    assert.equal(await stroke.getAttribute("d"), frontInk, "turning did not erase the front ink");
    assert.equal(await marker.getAttribute("data-marker-tray"), "holding");
    assert.equal(await attr(page, "station"), "whiteboard");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

async function withInkBoard(context, exercise) {
  const started = Date.now();
  const step = (name) => context.diagnostic(`ink faces +${Date.now() - started}ms: ${name}`);
  const { close, page, logs } = await launch({ signal: context.signal, width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).click();
    await readyBoardBox(page);
    step("board ready");
    const board = page.locator("[data-whiteboard-face]");
    const marker = page.getByRole("button", { name: "Whiteboard marker" });
    const tray = page.locator("[data-board-fixed-tray]");
    const stroke = page.locator("[data-board-stroke]");
    const grip = page.locator('[data-board-grip="right"]');
    const electra = page.getByRole("button", { name: /Electra Megason/ });
    const draw = async (label) => {
      const area = page.getByLabel(label, { exact: true });
      await marker.click();
      const r = await area.boundingBox();
      assert.ok(r);
      await drag(page, [Math.round(r.x + r.width * .38), Math.round(r.y + r.height * .48)], [48, 18], { steps: 3 });
      await marker.click();
      await stroke.waitFor({ state: "attached" });
      step(`drew on ${label}`);
      return stroke.getAttribute("d");
    };
    await exercise({ page, board, tray, stroke, grip, electra, draw, step });
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
}

test("whiteboard keeps front and career detail ink separate across keyboard flips", { timeout: 240000 }, (context) =>
  withInkBoard(context, async ({ page, board, tray, stroke, grip, electra, draw, step }) => {
    const position = await tray.locator('[data-physical-marker="blue"]').boundingBox();
    const frontInk = await draw("Career timeline");
    await electra.click();
    await page.getByRole("heading", { name: "Electra Megason", exact: true }).waitFor();
    assert.match(await board.getAttribute("data-whiteboard-face"), /^detail:/);
    assert.equal(await stroke.count(), 0);
    await draw("Career detail");
    assert.deepEqual(await tray.locator('[data-physical-marker="blue"]').boundingBox(), position, "marker tray does not flip with the board");
    await grip.press("Enter");
    assert.equal(await board.getAttribute("data-whiteboard-face"), "front");
    assert.equal(await stroke.getAttribute("d"), frontInk);
    step("front ink restored by keyboard");
  })
);

test("whiteboard blank ink does not replace saved career detail ink", { timeout: 240000 }, (context) =>
  withInkBoard(context, async ({ page, board, stroke, grip, electra, draw, step }) => {
    await electra.click();
    const entryInk = await draw("Career detail");
    // Press both flips on the focused real control; press() re-focuses/checks the locator
    // on each call, while the stable grip stays focused after the first flip.
    await grip.press("Enter");
    assert.equal(await board.getAttribute("data-whiteboard-face"), "front");
    assert.equal(await grip.evaluate((element) => document.activeElement === element), true);
    await page.keyboard.press("Enter");
    assert.equal(await board.getAttribute("data-whiteboard-face"), "blank");
    assert.equal(await stroke.count(), 0, "detail ink does not leak to the blank face");
    step("blank face started clean");
    await draw("Free drawing board");
    await grip.press("Enter");
    const kanomi = page.getByRole("button", { name: /Kanomi/ });
    assert.ok(await kanomi.count(), "board-specific display label uses Kanomi");
    assert.doesNotMatch(await kanomi.innerText(), /LTD/i);
    await electra.click();
    assert.equal(await stroke.getAttribute("d"), entryInk);
    assert.equal(await board.getAttribute("data-whiteboard-moving"), "false", "reduced motion settles immediately");
    step("detail ink restored after blank drawing");
  })
);

test("whiteboard touch edge fling settles on a face with its tray upright", { timeout: 240000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 844, height: 390, mobile: true, reducedMotion: "no-preference" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).tap();
    await readyBoardBox(page);
    const board = page.locator("[data-whiteboard-face]");
    const grip = page.locator('[data-board-grip="right"]');
    const tray = page.locator("[data-board-fixed-tray]");
    const base = await tray.locator('[data-physical-marker="blue"]').boundingBox();
    const r = await grip.boundingBox();
    assert.ok(r);
    const t = await touchSession(page);
    const x = Math.min(837, Math.round(r.x + r.width / 2));
    const y = Math.round(r.y + r.height * .33);
    await t.down(1, x, y);
    await t.move(1, x, y + 36);
    await t.move(1, x, y + 80);
    await page.waitForFunction(() => document.querySelector("[data-whiteboard-face]")?.getAttribute("data-whiteboard-moving") === "true");
    await t.up(1);
    await page.waitForFunction(() => document.querySelector("[data-whiteboard-face]")?.getAttribute("data-whiteboard-moving") === "false");
    assert.match(await board.getAttribute("data-whiteboard-face"), /^(front|blank)$/);
    assert.deepEqual(await tray.locator('[data-physical-marker="blue"]').boundingBox(), base);
    assert.equal(await grip.evaluate((node) => getComputedStyle(node.parentElement.firstElementChild).transform), "none");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

test("whiteboard close-up keeps the same scene mesh and paints ink on that mesh", { timeout: 180000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.waitForFunction(() => window.__roomWhiteboard?.());
    const physical = () => page.evaluate(() => window.__roomWhiteboard());
    const initial = await physical();
    const rim = await page.evaluate(() => window.__roomScreenOf("whiteboard-hinge"));
    assert.ok(rim, "the board physically exists before entering");
    await page.getByRole("button", { name: /^Whiteboard:/ }).tap();
    const r = await readyBoardBox(page);
    const front = page.getByLabel("Career timeline", { exact: true });
    assert.equal(await front.evaluate((node) => getComputedStyle(node).backgroundColor), "rgba(0, 0, 0, 0)");
    assert.equal(await page.locator('[data-whiteboard-surface="physical"]').count(), 1);
    const entered = await physical();
    assert.equal(entered.hinge, initial.hinge, "camera focus did not swap boards");
    assert.equal(entered.frontVersion, initial.frontVersion, "camera focus did not replace the timeline texture");
    const box = await page.locator('button[data-physical-marker="blue"]').boundingBox();
    assert.ok(box && box.x >= 0 && box.y + box.height < 844, "the real projected marker is reachable");

    await page.getByRole("button", { name: "Whiteboard marker" }).tap();
    const t = await touchSession(page);
    const x = Math.round(r.x + r.width * .5);
    const y = Math.round(r.y + r.height * .5);
    await t.down(17, x, y);
    await t.move(17, x + 35, y + 18);
    await t.up(17);
    await page.waitForFunction((version) => window.__roomWhiteboard().frontVersion > version, entered.frontVersion);
    assert.equal(await page.locator('[data-board-stroke]').count(), 1);
    await page.getByRole("button", { name: "Whiteboard marker" }).tap();

    const grip = page.getByRole("button", { name: "Flip whiteboard from right edge" });
    const gripBox = await grip.boundingBox();
    assert.ok(gripBox && gripBox.x >= 0 && gripBox.x + gripBox.width <= 390, "grip stays inside the phone viewport");
    const beforeScroll = await page.evaluate(() => window.scrollX);
    await grip.tap();
    await page.waitForFunction(() => Math.cos(window.__roomWhiteboard().angle) < -.999);
    assert.equal(await page.getByLabel("Free drawing board", { exact: true }).count(), 1);
    assert.equal(await page.locator("[data-board-stroke]").count(), 0);
    assert.equal((await physical()).hinge, initial.hinge);
    assert.equal(await page.evaluate(() => window.scrollX), beforeScroll, "flipping never pans the page horizontally");
    assert.deepEqual(await page.locator('button[data-physical-marker="blue"]').boundingBox(), box);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

const waitForBoardFace = (page, face) =>
  page.locator(`[data-whiteboard-face="${face}"][data-whiteboard-moving="false"]`).waitFor();

test("mouse drags and wheel turn the same physical board; a normal entry click still opens details", { timeout: 240000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 1280, height: 800 });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).click();
    const r = await readyBoardBox(page);
    const kanomi = page.getByRole("button", { name: /^Kanomi \(/ });
    assert.doesNotMatch(await kanomi.getAttribute("aria-label"), /LTD|Kenomy/);
    const entry = await kanomi.boundingBox();
    assert.ok(entry);
    const x = Math.round(entry.x + entry.width * .5);
    const y = Math.round(entry.y + entry.height * .5);
    const dragFace = async (start, delta) => {
      await page.mouse.move(x, start);
      await page.mouse.down();
      await page.mouse.move(x, start + delta, { steps: 6 });
      await page.mouse.up();
    };

    await dragFace(y, 22);
    await waitForBoardFace(page, "front");
    assert.equal(await page.getByRole("article", { name: "Kanomi" }).count(), 0, "a short drag over an entry does not open its detail");
    await dragFace(y, 98);
    await waitForBoardFace(page, "blank");
    await page.waitForFunction(() => Math.abs(window.__roomWhiteboard().angle - Math.PI) < .001);
    await dragFace(Math.round(r.y + r.height * .70), -105);
    await waitForBoardFace(page, "front");
    await page.waitForFunction(() => Math.abs(window.__roomWhiteboard().angle) < .001);

    await page.mouse.move(Math.round(r.x + r.width * .6), Math.round(r.y + r.height * .54));
    await page.mouse.wheel(0, -100);
    await waitForBoardFace(page, "blank");
    await page.waitForFunction(() => Math.abs(window.__roomWhiteboard().angle + Math.PI) < .001);
    await page.getByRole("button", { name: "Return to front from left edge" }).click();
    await waitForBoardFace(page, "front");
    await kanomi.click();
    await page.getByRole("heading", { name: "Kanomi", exact: true }).waitFor();
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

test("native touch turns the board both ways and the marker cue stays at its stationary slot", { timeout: 240000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).tap();
    const r = await readyBoardBox(page);
    const blue = page.locator('[data-physical-marker="blue"]');
    const trayPosition = await blue.boundingBox();
    const t = await touchSession(page);
    const x = Math.round(r.x + r.width * .48);
    const top = Math.round(r.y + r.height * .20);
    const bottom = Math.round(r.y + r.height * .80);
    const gesture = async (id, from, to) => {
      await t.down(id, x, from);
      await t.move(id, x, Math.round((from + to) / 2));
      await t.move(id, x, to);
      await t.up(id);
    };
    await gesture(20, top, Math.max(top + 85, bottom));
    await waitForBoardFace(page, "blank");
    await page.waitForFunction(() => Math.abs(window.__roomWhiteboard().angle - Math.PI) < .001);
    await gesture(21, bottom, Math.min(bottom - 85, top));
    await waitForBoardFace(page, "front");

    await blue.tap();
    const cue = blue.locator("[data-board-return-cue]");
    await cue.waitFor({ state: "visible" });
    assert.equal(await cue.evaluate((node) => getComputedStyle(node).animationName), "none");
    await gesture(22, top, Math.max(top + 85, bottom));
    assert.equal(await page.locator("[data-board-stroke]").count(), 1, "with a marker held the same gesture writes instead of turning");
    await waitForBoardFace(page, "front");
    await sleep(1900);
    assert.ok(await cue.isVisible(), "the return glow stays past the old timeout while the marker is held");
    assert.deepEqual(await blue.boundingBox(), trayPosition);
    await blue.tap();
    assert.equal(await blue.getAttribute("aria-pressed"), "false");
    assert.equal(await blue.locator("[data-board-return-slot]").count(), 0);
    assert.equal(await page.evaluate(() => window.scrollX), 0);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

test("whiteboard snaps out of interrupted edge and face drags; wheel still turns after a lost capture", { timeout: 180000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 1280, height: 800 });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).click();
    const r = await readyBoardBox(page);
    const grip = page.locator('[data-board-grip="right"]');
    const box = await grip.boundingBox();
    assert.ok(box);
    const nearHalf = () => page.waitForFunction(() => {
      const a = window.__roomWhiteboard().angle;
      return Math.abs(Math.sin(a)) > .9;
    });
    const settled = () => page.waitForFunction(() => {
      const board = document.querySelector("[data-whiteboard-surface]");
      return board?.getAttribute("data-whiteboard-moving") === "false" &&
        Math.abs(Math.sin(window.__roomWhiteboard().angle)) < .001;
    }, null, { timeout: 6000 });

    await grip.evaluate(el => el.addEventListener("pointerdown", ev => { el.dataset.regressionPointer = String(ev.pointerId); }, { once: true }));
    const [gx, gy] = [box.x + box.width / 2, box.y + box.height * .25];
    await page.mouse.move(gx, gy);
    await page.mouse.down();
    await page.mouse.move(gx, gy + 71, { steps: 4 });
    await nearHalf();
    await grip.evaluate(el => el.releasePointerCapture(Number(el.dataset.regressionPointer)));
    // A move flushes the pending native lostpointercapture before any release.
    await page.mouse.move(gx + 40, gy + 71);
    await settled();
    await page.mouse.up();
    await waitForBoardFace(page, "front");

    const [x, y] = [r.x + r.width * .5, r.y + r.height * .25];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 70, { steps: 4 });
    await nearHalf();
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await settled();
    await page.mouse.up();
    await waitForBoardFace(page, "front");
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 90);
    await waitForBoardFace(page, "blank");
    await settled();
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

test("whiteboard clips ink at the edge, starts fresh on re-entry, and removes the active marker on face change", { timeout: 180000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).click();
    const r = await readyBoardBox(page);
    const blue = page.locator('[data-physical-marker="blue"]');
    await blue.click();
    const cursor = page.locator("[data-marker-in-hand]");
    const strokes = page.locator("[data-board-stroke]");
    const x = r.x + r.width * .26;
    const y = r.y + r.height * .26;
    await page.mouse.move(r.x + 7, y);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.move(r.x - 20, y, { steps: 5 });
    await cursor.waitFor({ state: "hidden" });
    await page.mouse.move(r.x - 20, y + 140);
    await page.mouse.move(x, y + 140, { steps: 5 });
    await page.mouse.up();
    assert.equal(await cursor.count(), 1);
    assert.equal(await strokes.count(), 2, "leaving and re-entering creates independently clipped strokes");
    const ink = await strokes.evaluateAll(nodes => nodes.map(n => n.getAttribute("d")));
    const geometry = ink.map(d => Array.from(d.matchAll(/(?:M|L| )(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g), m => [Number(m[1]), Number(m[2])]));
    assert.ok(geometry[0].length > 1 && geometry[1].length > 1);
    const [edgeOut, edgeIn] = [geometry[0].at(-1), geometry[1][0]];
    assert.ok(Math.abs(edgeOut[0]) < .001 && Math.abs(edgeIn[0]) < .001, "ink reaches, but never crosses, the actual edge");
    assert.ok(edgeIn[1] - edgeOut[1] > 100, "re-entry has a separate endpoint, not a long ghost line");
    await blue.click();
    await cursor.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Flip whiteboard from right edge" }).click();
    await waitForBoardFace(page, "blank");
    assert.equal(await strokes.count(), 0);
    assert.equal(await cursor.count(), 0);
    await page.getByRole("button", { name: "Return to front from right edge" }).click();
    await waitForBoardFace(page, "front");
    assert.deepEqual(await strokes.evaluateAll(nodes => nodes.map(n => n.getAttribute("d"))), ink);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

test("whiteboard mobile touch cancellation at the corner unlocks the board and preserves the fixed tray", { timeout: 180000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 390, height: 844, mobile: true });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).tap();
    const r = await readyBoardBox(page);
    const blue = page.locator('[data-physical-marker="blue"]');
    const tray = await blue.boundingBox();
    const t = await touchSession(page);
    const x = Math.round(r.x + r.width * .18);
    const y = Math.round(r.y + r.height * .13);
    await t.down(1, x, y);
    await t.move(1, x + 9, y + 35);
    await t.move(1, x + 17, y + 72);
    await page.waitForFunction(() => Math.abs(Math.sin(window.__roomWhiteboard().angle)) > .9);
    await t.cancel();
    await waitForBoardFace(page, "front");
    await page.waitForFunction(() => Math.abs(Math.sin(window.__roomWhiteboard().angle)) < .001);

    await blue.tap();
    const marker = page.locator("[data-marker-in-hand]");
    await t.down(2, x, y);
    await t.move(2, x + 16, y + 25);
    await marker.waitFor({ state: "visible" });
    await t.cancel();
    await marker.waitFor({ state: "hidden" });
    assert.equal(await page.locator("[data-board-stroke]").count(), 1);
    await blue.tap();
    assert.deepEqual(await blue.boundingBox(), tray);
    await page.getByRole("button", { name: "Flip whiteboard from right edge" }).tap();
    await waitForBoardFace(page, "blank");
    assert.equal(await page.locator("[data-board-stroke]").count(), 0);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

test("career cue traces a marker oval on hover, erases between rows and leaves ink untouched", { timeout: 180000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 1280, height: 800, init: () => {
    window.careerCueAnimations = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (this.parentElement?.hasAttribute("data-board-career-cue")) {
        window.careerCueAnimations.push([this.dataset.entry, frames.at(-1).strokeDashoffset, options.duration]);
      }
      return animate.call(this, frames, options);
    };
  } });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).click();
    const board = page.getByLabel("Career timeline", { exact: true });
    await readyBoardBox(page);
    const entries = board.getByRole("button");
    const ring = page.locator("[data-board-career-cue] path");
    await entries.first().hover();
    await page.waitForFunction(() => window.careerCueAnimations.length >= 1);
    const first = await ring.getAttribute("data-entry");
    assert.match(first, /^experience:/);
    assert.match(await ring.getAttribute("d"), /^M .+\s+C /);
    await entries.nth(1).hover();
    await page.waitForFunction((previous) => {
      const entry = document.querySelector("[data-board-career-cue] path").dataset.entry;
      return entry && entry !== previous;
    }, first);
    const second = await ring.getAttribute("data-entry");
    assert.deepEqual(await page.evaluate(() => window.careerCueAnimations.slice(-3)), [[first, "0", 370], [first, "1", 135], [second, "0", 370]]);
    assert.equal(await page.locator("[data-board-stroke]").count(), 0);
    await entries.nth(1).click();
    await page.getByLabel("Career detail", { exact: true }).waitFor();
    assert.equal(await ring.getAttribute("d"), null);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

test("career cue works on keyboard and stationary touch, not during swipe or when a marker is held", { timeout: 180000 }, async (context) => {
  const { close, page, logs } = await launch({ signal: context.signal, width: 412, height: 850, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Whiteboard:/ }).tap();
    await readyBoardBox(page);
    const board = page.getByLabel("Career timeline", { exact: true });
    const first = board.getByRole("button").first();
    const ring = page.locator("[data-board-career-cue] path");
    await board.focus();
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelector("[data-board-career-cue] path")?.hasAttribute("d"));
    assert.equal(await ring.evaluate(path => path.getAnimations().length), 0, "reduced motion renders a static ring");
    await first.blur();
    const { x, y, width, height } = await first.boundingBox();
    const [cx, cy] = [Math.round(x + width / 2), Math.round(y + height / 2)];
    const touch = await touchSession(page);
    await touch.down(1, cx, cy);
    await page.waitForFunction(() => document.querySelector("[data-board-career-cue] path")?.hasAttribute("d"));
    await touch.move(1, cx + 28, cy);
    await page.waitForFunction(() => !document.querySelector("[data-board-career-cue] path")?.hasAttribute("d"));
    await touch.cancel();
    const marker = page.locator('button[data-physical-marker="blue"]');
    await marker.tap();
    await touch.down(2, cx, cy);
    await sleep(200);
    assert.equal(await ring.getAttribute("d"), null);
    await touch.cancel();
    await marker.tap();
    await first.tap();
    await page.getByLabel("Career detail", { exact: true }).waitFor();
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
  }
});

for (const mobile of [false, true]) test(`real shelf eraser removes only user ink (${mobile?"touch":"mouse"})`, {timeout: 130000}, async (context) => {
  const {page,close,logs}=await launch({ signal: context.signal, width:mobile?390:1280,height:mobile?844:800,mobile,reducedMotion:mobile?"reduce":"no-preference"});
  try {
    await openRoom(page);
    const station=page.getByRole("button",{name:/^Whiteboard:/});
    await (mobile?station.tap():station.click());
    await page.waitForSelector('[data-room][data-station="whiteboard"][data-settled="true"]');
    const eraser=page.getByRole("button",{name:"Whiteboard eraser"}), mark=page.getByRole("button",{name:"Whiteboard marker",exact:true});
    const board=page.getByLabel("Career timeline",{exact:true});
    const ink=page.locator("[data-board-stroke]");
    const hit=async target=>mobile?target.tap():target.click();
    const frames=page.locator("[data-board-dock-frame]");
    const cues=page.locator("[data-board-return-cue]");
    const pressed=page.locator('[data-board-fixed-tray] button[aria-pressed="true"]');
    const assertIdleTray = async () => {
      assert.equal(await frames.count(), 0);
      assert.equal(await cues.count(), 0);
      assert.equal(await pressed.count(), 0);
    };
    await assertIdleTray();
    await hit(mark);
    assert.equal(await frames.count(), 4);
    assert.deepEqual(await frames.evaluateAll(nodes => nodes.map(el => getComputedStyle(el).borderTopStyle)), Array(4).fill("dashed"));
    assert.ok(await mark.locator("[data-board-return-cue]").isVisible());
    assert.equal(await mark.locator("[data-board-return-slot]").count(), 1);
    const r=await board.boundingBox(); assert.ok(r);
    const a=[Math.round(r.x+r.width*.37),Math.round(r.y+r.height*.51)];
    const b=[Math.round(r.x+r.width*.6),a[1]];
    const draw=async () =>{
      if(mobile){const ts=await touchSession(page);await ts.down(1,...a);await ts.move(1,...b);await ts.up(1);}
      else{await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(...b,{steps:4});await page.mouse.up();}
    };
    await draw();assert.equal(await ink.count(),1);
    await hit(eraser);assert.equal(await eraser.getAttribute("aria-pressed"),"true");
    assert.equal(await eraser.getAttribute("data-eraser-tray"),"empty");
    assert.equal(await pressed.count(), 1);
    assert.equal(await frames.count(), 4);
    assert.equal(await page.locator("[data-board-return-slot]").count(), 1);
    assert.equal(await cues.count(), 1);
    assert.ok(await eraser.locator("[data-board-return-cue]").isVisible());
    const returnSlot=eraser.locator("[data-board-return-slot]");
    assert.ok(await returnSlot.isVisible());
    assert.ok(await frames.evaluateAll((nodes, reduced) => nodes.every(el => {
      const { animationName, animationIterationCount } = getComputedStyle(el);
      return !reduced && el.hasAttribute("data-board-return-slot")
        ? animationName.includes("dock-return") && animationIterationCount === "infinite"
        : animationName === "none";
    }), mobile), "only the return slot pulses, and it stays static with reduced motion");
    if (!mobile) {
      await page.emulateMedia({ forcedColors: "active" });
      assert.equal(await cues.evaluate(el => getComputedStyle(el).outlineStyle), "solid");
      await page.emulateMedia({ forcedColors: "none" });
    }
    await draw();
    await ink.waitFor({state:"detached"});
    await hit(eraser);assert.equal(await eraser.getAttribute("data-eraser-tray"),"holding");
    await assertIdleTray();
    if (!mobile) {
      await eraser.focus();
      await page.keyboard.press("Enter");
      assert.ok(await returnSlot.isVisible());
      assert.equal(await eraser.evaluate(el => el === document.activeElement), true);
      await page.keyboard.press("Enter");
      await assertIdleTray();
    }
    assert.ok(await board.getByRole("button").first().isEnabled());
    assert.deepEqual(realErrors(logs),[]);
  } finally { await close(); }
});
