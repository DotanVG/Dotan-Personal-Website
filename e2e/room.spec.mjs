// The 3D room (Explore mode): keyboard station navigation, game iframes created only on demand,
// reduced motion, mode switching both ways, and the no-WebGL fallback.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, sleep } from "./lib.mjs";

const room = (page) => page.locator("[data-room]");
const attr = (page, name) => room(page).getAttribute(`data-${name}`);

async function openRoom(page, query = "?mode=explore") {
  // Never load a real game in tests: a local stub stands in for every game origin.
  const gameRequests = [];
  await page.route(/https:\/\/((count-dawn|beat-em-pie|orbital-breach|dotkemon)\.vercel\.app|react-node-url-mdata-fetch-dotanv\.netlify\.app)\//, (route) => {
    gameRequests.push(route.request().url());
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>stub</title><h1>game stub</h1>" });
  });
  await page.goto(BASE + "/" + query, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]', { timeout: 60000 });
  return gameRequests;
}

const settled = (page, station) =>
  page.waitForSelector(`[data-room][data-station="${station}"][data-settled="true"]`, { timeout: 30000 });
const focusedText = (page) => page.evaluate(() => document.activeElement?.textContent?.trim());

test("keyboard: arrows and Tab visit stations, Enter opens, Esc steps back; games load only when picked", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800 });
  try {
    const gameRequests = await openRoom(page);
    assert.equal(await attr(page, "station"), "overview");

    await page.keyboard.press("ArrowRight");
    assert.equal(await attr(page, "station"), "arcade");
    assert.equal(await attr(page, "settled"), "false", "the camera is flying, not cutting");
    assert.equal(await focusedText(page), "Arcade", "focus follows the station into the dock");
    await page.keyboard.press("Enter");
    await settled(page, "arcade");
    const panel = page.locator('[data-room-panel="arcade"]');
    await panel.waitFor();
    assert.equal(await attr(page, "open"), "true");
    assert.ok(await panel.evaluate((el) => el.contains(document.activeElement)), "focus moves into the opened station");
    assert.equal(await page.locator("iframe").count(), 0, "no iframe before a game is chosen");
    assert.deepEqual(gameRequests, [], "no game is fetched before it is chosen");

    await panel.getByRole("button", { name: /Dotkemon/ }).click();
    const frame = page.locator('iframe[title^="Dotkemon"]');
    await frame.waitFor();
    assert.equal(await frame.getAttribute("src"), "https://dotkemon.vercel.app/");
    assert.match(await frame.getAttribute("sandbox"), /allow-scripts/);
    await page.getByRole("button", { name: "Fullscreen" }).waitFor();
    await page.keyboard.press("Escape");
    await panel.getByRole("button", { name: /Count Dawn/ }).waitFor();
    assert.equal(await page.locator("iframe").count(), 0, "Esc closes the game, back to the picker");

    // A second game loads in the same player and keeps the fallback link.
    await panel.getByRole("button", { name: /Count Dawn/ }).click();
    assert.equal(await page.getByRole("link", { name: /Open in new tab/ }).getAttribute("href"), "https://count-dawn.vercel.app/");
    assert.equal(await panel.locator('iframe[title^="Count Dawn"]').getAttribute("src"), "https://count-dawn.vercel.app/");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await settled(page, "overview");
    assert.equal(await attr(page, "open"), "false");
    assert.equal(await focusedText(page), "Overview", "Esc returns focus to the dock");

    await page.keyboard.press("ArrowLeft");
    assert.equal(await attr(page, "station"), "whiteboard", "left from the overview wraps to the last station");
    await page.keyboard.press("Enter");
    const board = page.locator('[data-room-panel="whiteboard"]');
    await board.waitFor();
    for (const text of ["Zota", "Ness Technologies", "Kanomi LTD", "Electra Megason LTD", "HackerU Pro", "ORT College, Rehovot"]) {
      assert.ok(await board.getByText(text, { exact: false }).first().isVisible(), text);
    }
    assert.ok((await board.locator("li li").count()) >= 20, "bullets are nested under each entry");
    await page.keyboard.press("Escape");
    await settled(page, "overview");

    // Tab onto a station button previews it without opening.
    await page.keyboard.press("Tab");
    assert.equal(await focusedText(page), "Arcade");
    assert.equal(await attr(page, "station"), "arcade");
    assert.equal(await attr(page, "open"), "false");
    await page.keyboard.press("Tab");
    assert.equal(await attr(page, "station"), "computer");
    await page.keyboard.press("Enter");
    const desk = page.locator('[data-room-panel="computer"]');
    await desk.waitFor();
    assert.equal(await desk.locator("iframe").count(), 0);
    await desk.getByRole("button", { name: "Open project" }).click();
    const project = desk.locator('iframe[title^="URL Metadata Fetcher"]');
    assert.equal(await project.getAttribute("src"), "https://react-node-url-mdata-fetch-dotanv.netlify.app/");
    await page.getByRole("button", { name: /Close project/ }).click();
    assert.equal(await project.count(), 0);

    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("arcade picker shows every tile without scrolling at 844x390, and the game stays 16:9", { timeout: 120000 }, async () => {
  const { browser, page, logs } = await launch({ width: 844, height: 390, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Arcade/ }).click();
    const panel = page.locator('[data-room-panel="arcade"]');
    await panel.waitFor();
    await settled(page, "arcade");
    // The panel shell mounts before the lazy-loaded picker.
    await panel.getByRole("heading", { name: "Select a game" }).waitFor();
    const list = panel.locator("ul");
    const tiles = panel.locator("ul button");
    assert.equal(await tiles.count(), 4);
    const fit = await list.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight, scrollW: el.scrollWidth, clientW: el.clientWidth, ...el.getBoundingClientRect().toJSON() }));
    assert.ok(fit.scroll <= fit.client, `picker list clips (scrollHeight ${fit.scroll} > clientHeight ${fit.client})`);
    assert.ok(fit.scrollW <= fit.clientW, `picker list scrolls sideways (scrollWidth ${fit.scrollW} > clientWidth ${fit.clientW})`);
    const boxes = await tiles.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
    for (const [i, b] of boxes.entries()) {
      assert.ok(b.top >= fit.top - 0.5 && b.bottom <= fit.bottom + 0.5, `tile ${i} is clipped (${b.top.toFixed(0)}–${b.bottom.toFixed(0)} outside ${fit.top.toFixed(0)}–${fit.bottom.toFixed(0)})`);
      assert.ok(b.left >= fit.left - 0.5 && b.right <= fit.right + 0.5, `tile ${i} is clipped sideways (${b.left.toFixed(0)}–${b.right.toFixed(0)} outside ${fit.left.toFixed(0)}–${fit.right.toFixed(0)})`);
      // The art is 16:9 and drawn object-cover: a tile of any other shape crops it.
      assert.ok(Math.abs(b.width / b.height - 16 / 9) < 0.03, `tile ${i} is ${b.width.toFixed(0)}x${b.height.toFixed(0)}, not 16:9: its art is cropped`);
      assert.ok(b.width >= 120, `tile ${i} is only ${b.width.toFixed(0)} px wide`);
    }
    await tiles.first().click();
    const frame = page.locator("iframe");
    await frame.waitFor();
    const box = await frame.boundingBox();
    assert.ok(box.width >= 400 && box.height >= 200, `game frame ${box.width.toFixed(0)}x${box.height.toFixed(0)}`);
    assert.ok(Math.abs(box.width / box.height - 16 / 9) < 0.02, `game frame aspect ${ (box.width / box.height).toFixed(3) }`);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("clicking a station in the 3D scene flies there and opens it", { timeout: 90000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800 });
  try {
    await openRoom(page);
    // The monitor sits at the centre of the overview.
    await page.mouse.click(660, 330);
    await settled(page, "computer");
    await page.locator('[data-room-panel="computer"]').waitFor();
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("reduced motion: camera moves are instant cuts", { timeout: 90000 }, async () => {
  const { browser, page, logs } = await launch({ width: 844, height: 390, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    // Count animation frames, not ms (CI software GL can take seconds per frame). Includes Playwright polling latency.
    for (const key of ["ArrowRight", "ArrowRight", "ArrowRight"]) {
      await page.evaluate(() => {
        window.__frames = 0;
        const tick = () => {
          window.__frames++;
          window.__raf = requestAnimationFrame(tick);
        };
        window.__raf = requestAnimationFrame(tick);
      });
      await page.keyboard.press(key);
      await page.waitForSelector('[data-room][data-settled="true"]', { timeout: 30000 });
      const frames = await page.evaluate(() => (cancelAnimationFrame(window.__raf), window.__frames));
      assert.ok(frames <= 15, `cut in ${frames} frames (a flight takes ~90)`);
    }
    assert.equal(await attr(page, "station"), "whiteboard");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("mode toggle: clean -> room -> clean keeps other query params", { timeout: 90000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800 });
  try {
    await page.goto(BASE + "/?ref=test", { waitUntil: "load" });
    await page.locator("[data-mini-dotan]").waitFor();
    await page.getByRole("button", { name: /^explore$/i }).click();
    await page.waitForURL(/mode=explore/);
    await page.waitForSelector('[data-room][data-ready="true"]', { timeout: 60000 });
    assert.equal(await page.locator("#top").count(), 0, "the clean page is gone");
    await page.getByRole("button", { name: "Clean view", exact: true }).click();
    await page.waitForURL((u) => !u.searchParams.has("mode"));
    assert.equal(new URL(page.url()).searchParams.get("ref"), "test");
    await page.locator("#top").waitFor();
    assert.equal(await page.locator("[data-room]").count(), 0);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("without WebGL the room offers the clean view instead", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({
    width: 1280,
    height: 800,
    init: () => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/.test(type) ? null : get.call(this, type, ...rest);
      };
    },
  });
  try {
    await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
    const alert = page.locator("[data-room-fallback]");
    await alert.waitFor({ timeout: 30000 });
    assert.match(await alert.textContent(), /needs WebGL/);
    assert.equal(await alert.getByRole("link", { name: "Clean view" }).getAttribute("href"), "/");
    await sleep(300);
    assert.equal(await page.locator("canvas").count(), 0);
  } finally {
    await browser.close();
  }
});
