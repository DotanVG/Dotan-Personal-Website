// The 3D room (Explore mode): keyboard station navigation, game iframes created only on demand,
// reduced motion, mode switching both ways, and the no-WebGL fallback.
import { observeNavigation } from "./navigation-diagnostic.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, shot, sleep, touchSession } from "./lib.mjs";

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

test("keyboard: arrows and Tab visit stations, Enter opens, Esc steps back; games load only when picked", { timeout: 240000 }, async (t) => {
  const started = performance.now();
  const stamp = (phase) => { console.log(`[e2e-timing room-keyboard] +${Math.round(performance.now() - started)}ms ${phase}`); };
  stamp("browser:launch");
  const { close, page, logs } = await launch({ width: 1280, height: 800, signal: t.signal });
  try {
    stamp("room:open");
    const gameRequests = await openRoom(page);
    assert.equal(await attr(page, "station"), "overview");

    // A real keypress schedules a React update; the Playwright key call can finish first.
    stamp("arcade:preview");
    await page.keyboard.press("ArrowRight");
    await room(page).and(page.locator('[data-station="arcade"][data-settled="false"]')).waitFor({ state: "attached", timeout: 5000 });
    assert.equal(await focusedText(page), "Arcade", "focus follows the station into the dock");
    await page.keyboard.press("Enter");
    await settled(page, "arcade");
    const panel = page.locator('[data-room-panel="arcade"]');
    await panel.waitFor();
    assert.equal(await attr(page, "open"), "true");
    assert.ok(await panel.evaluate((el) => el.contains(document.activeElement)), "focus moves into the opened station");
    assert.equal(await page.locator("iframe").count(), 0, "no iframe before a game is chosen");
    assert.deepEqual(gameRequests, [], "no game is fetched before it is chosen");

    stamp("arcade:dotkemon");
    await panel.getByRole("option", { name: /Dotkemon/ }).click();
    const frame = page.locator('iframe[title^="Dotkemon"]');
    await frame.waitFor();
    assert.equal(await frame.getAttribute("src"), "https://dotkemon.vercel.app/?arcade=1");
    assert.match(await frame.getAttribute("sandbox"), /allow-scripts/);
    await page.getByRole("button", { name: "Fullscreen" }).waitFor();
    await page.keyboard.press("Escape");
    await panel.getByRole("option", { name: /Count Dawn/ }).waitFor();
    assert.equal(await page.locator("iframe").count(), 0, "Esc closes the game, back to the picker");

    // A second game loads in the same player and keeps the fallback link.
    stamp("arcade:count-dawn");
    await panel.getByRole("option", { name: /Count Dawn/ }).click();
    assert.equal(await page.getByRole("link", { name: /Open in new tab/ }).getAttribute("href"), "https://count-dawn.vercel.app/");
    assert.equal(await panel.locator('iframe[title^="Count Dawn"]').getAttribute("src"), "https://count-dawn.vercel.app/?cabinet=1");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await settled(page, "overview");
    assert.equal(await attr(page, "open"), "false");
    assert.equal(await focusedText(page), "Overview", "Esc returns focus to the dock");

    // Tab onto a station button previews it without opening.
    await page.keyboard.press("Tab");
    await room(page).and(page.locator('[data-station="arcade"]')).waitFor({ state: "attached", timeout: 5000 });
    assert.equal(await focusedText(page), "Arcade");
    assert.equal(await attr(page, "open"), "false");
    await page.keyboard.press("Tab");
    await room(page).and(page.locator('[data-station="computer"]')).waitFor({ state: "attached", timeout: 5000 });
    await page.keyboard.press("Enter");
    const desk = page.locator('[data-room-panel="computer"]');
    await desk.waitFor();
    assert.equal(await desk.locator("iframe").count(), 0);
    stamp("computer:open-project");
    await desk.getByRole("button", { name: "Open project" }).click();
    const project = desk.locator('iframe[title^="URL Metadata Fetcher"]');
    assert.equal(await project.getAttribute("src"), "https://react-node-url-mdata-fetch-dotanv.netlify.app/");
    await page.getByRole("button", { name: /Close project/ }).click();
    assert.equal(await project.count(), 0);

    stamp("assert:end");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    stamp("browser:close");
    await close();
  }
});

test("keyboard: physical whiteboard entries open, focus and return to overview", { timeout: 240000 }, async (t) => {
  const started = performance.now();
  const stamp = (phase) => { console.log(`[e2e-timing room-whiteboard-keyboard] +${Math.round(performance.now() - started)}ms ${phase}`); };
  const { close, page, logs } = await launch({ width: 1280, height: 800, signal: t.signal, init: () => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    window.boardFrontDraws = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...args) {
      if (this.canvas.width === 1200 && this.canvas.height === 686 && this.textAlign === "start") {
        const m = this.measureText(text);
        window.boardFrontDraws.push({ text, x, y, left: x - m.actualBoundingBoxLeft, right: x + m.actualBoundingBoxRight,
          top: y - m.actualBoundingBoxAscent, bottom: y + m.actualBoundingBoxDescent });
      }
      return original.call(this, text, x, y, ...args);
    };
  } });
  try {
    await openRoom(page);
    assert.equal(await attr(page, "station"), "overview");
    stamp("whiteboard:preview");
    await page.keyboard.press("ArrowLeft");
    await room(page).and(page.locator('[data-station="whiteboard"]')).waitFor({ state: "attached", timeout: 5000 }); // left wraps to last station
    await page.keyboard.press("Enter");
    stamp("whiteboard:panel");
    const board = page.locator('[data-room-panel="whiteboard"]');
    await board.waitFor();
    const surface = board.locator('[data-whiteboard-surface="physical"]');
    const timeline = board.getByLabel("Career timeline", { exact: true });
    await timeline.waitFor({ state: "visible" });
    assert.equal(await surface.getAttribute("data-whiteboard-face"), "front");
    const draws = await page.evaluate(() => window.boardFrontDraws);
    const columns = [
      [50, [
        ["Zota", "AI Ops Specialist", "2026 - Present"],
        ["Zota", "Integration QA Specialist", "2025 - 2026"],
        ["Ness Technologies", "SAP Implementation & Training Specialist", "2024 - 2025"],
        ["Kanomi", "Software Full-Stack Developer", "2022 - 2024"],
        ["Electra Megason", "Low-Voltage Systems - Field Technician", "2019 - 2020"],
      ]],
      [640, [
        ["Nitzanim Program", "DevOps Engineering & Cloud Infrastructure", "2024"],
        ["HackerU Pro", "Full-Stack Development", "2022"],
        ["ORT College, Rehovot", "Electronics & Computers Practical Engineer", "2012 - 2014"],
        ["Military boarding school, Acre", "Bagrut & Technological Bagrut", "2009 - 2012"],
      ]],
    ];
    for (const [x, rows] of columns) rows.forEach(([name, detail, dates], i) => {
      const top = 108 + i * 116;
      const expected = [`• ${name}`, detail, dates].filter(Boolean);
      const row = draws.filter(draw => draw.x >= x && draw.x < x + 520 && draw.y >= top && draw.y < top + 102);
      const unique = [...new Map(row.map(draw => [`${draw.text}:${draw.x}:${draw.y}`, draw])).values()].sort((a, b) => a.y - b.y);
      assert.deepEqual(unique.map(draw => draw.text), expected, `physical front row: ${name}`);
      for (const [j, draw] of unique.entries()) {
        assert.ok(draw.left >= x + 2 && draw.right <= x + 518 && draw.top >= (j ? unique[j - 1].bottom + 2 : top + 1) && draw.bottom <= top + 101,
          `front board text fits without overlap: ${JSON.stringify(draw)}`);
      }
    });
    const stations = timeline.getByRole("button");
    // The words are drawn on the physical front face, but each row remains a named action.
    for (const name of ["Zota (2026 - Present) AI Ops Specialist", "Zota (2025 - 2026) Integration QA Specialist"]) {
      await timeline.getByRole("button", { name, exact: true }).waitFor({ state: "visible" });
    }
    for (const name of [ /^Ness Technologies \(/, /^HackerU Pro \(/, /^ORT College, Rehovot \(/, /^Kanomi \(/, /^Electra Megason \(/]) {
      await timeline.getByRole("button", { name }).waitFor({ state: "visible" });
    }
    const labels = await stations.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));
    assert.ok(labels.length >= 6, "the physical timeline exposes the career entries");
    assert.equal(new Set(labels).size, labels.length, "each entry is addressable on its own");
    let bulletCount = 0;
    for (const label of labels) {
      stamp("detail:start:" + label);
      const name = label.split(" (")[0];
      await timeline.getByRole("button", { name: label, exact: true }).focus();
      await page.keyboard.press("Enter");
      await surface.and(board.locator('[data-whiteboard-face^="detail:"][data-whiteboard-moving="false"]')).waitFor();
      stamp("detail:settled" + ":" + name);
      const card = board.getByRole("article", { name, exact: true });
      const heading = card.getByRole("heading", { name, level: 2, exact: true });
      assert.equal(await heading.textContent(), name);
      if (name === "Zota") {
        const [, years, role] = /^Zota \(([^)]+)\) (.+)$/.exec(label);
        assert.equal(await card.locator("p").textContent(), `${role} (${years})`);
      }
      await page.waitForFunction(() => document.activeElement?.tagName === "ARTICLE");
      assert.ok(await card.evaluate((el) => el === document.activeElement), "focus follows keyboard activation to accessible detail");
      const bullets = await card.locator("ul > li").count();
      assert.ok(bullets > 0, "entry details group their bullets under the card heading");
      bulletCount += bullets;

      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Return to front from left edge");
      await page.keyboard.press("Enter");
      stamp("front:return" + ":" + name);
      await surface.and(board.locator('[data-whiteboard-face="front"][data-whiteboard-moving="false"]')).waitFor();
    }
    assert.ok(bulletCount >= 20, "the detail side retains the full career bullet content");
    await page.keyboard.press("Escape");
    await settled(page, "overview");

    assert.deepEqual(realErrors(logs), []);
  } finally {
    await close();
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
    // A mounted picker is not yet laid out until its first projected frame.
    await page.waitForFunction(() => {
      const picker = document.querySelector('[data-room-panel="arcade"] ul');
      return !!picker && picker.getBoundingClientRect().height > 100;
    });
    // The tiles size from the list's height (cqh), which software GL can deliver a frame later
    // than the list itself. Wait for every tile to have a real box; a lasting crop still fails below.
    await page.waitForFunction(() => {
      const tiles = [...document.querySelectorAll('[data-room-panel="arcade"] ul button')];
      return tiles.length === 4 && tiles.every((el) => el.getBoundingClientRect().width >= 120);
    }, null, { timeout: 15000 }).catch(() => {});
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
    const caption = panel.locator("[data-arcade-play-caption]");
    assert.match(await caption.textContent(), /play Count Dawn/i);
    assert.ok((await caption.boundingBox()).y >= Math.max(...boxes.map((b) => b.bottom)) - 0.5, "caption is below the tiles");
    assert.equal(await panel.getByRole("option", { name: "Count Dawn", exact: true }).count(), 1);
    assert.equal(await tiles.locator("span.sr-only").count(), 4, "artwork has no visible title overlay");
    await tiles.first().press("ArrowRight");
    assert.match(await caption.textContent(), /play BeatEmPie/i);
    await tiles.first().click();
    const frame = page.locator("iframe");
    await frame.waitFor();
    const box = await frame.boundingBox();
    assert.ok(box.width >= 400 && box.height >= 200, `game frame ${box.width.toFixed(0)}x${box.height.toFixed(0)}`);
    if (Math.abs(box.width / box.height - 16 / 9) >= 0.02) {
      const layout = await frame.evaluate((iframe) => {
        const panel = iframe.closest("[data-arcade-view]");
        const measure = (el) => {
          const style = getComputedStyle(el);
          return { width: style.width, height: style.height, rows: style.gridTemplateRows };
        };
        return {
          viewport: [innerWidth, innerHeight, visualViewport?.height],
          shortLandscape: matchMedia("(max-height: 499px) and (orientation: landscape)").matches,
          iframe: measure(iframe), player: measure(iframe.parentElement), panel: measure(panel),
          panelVars: ["--arcade-active-width", "--arcade-active-height", "--arcade-active-top", "--arcade-game-width", "--arcade-game-height"]
            .map((name) => [name, getComputedStyle(panel).getPropertyValue(name)]),
        };
      });
      console.error("Unexpected first-frame game geometry", { box, layout: JSON.stringify(layout) });
    }
    assert.ok(Math.abs(box.width / box.height - 16 / 9) < 0.02, `game frame aspect ${ (box.width / box.height).toFixed(3) }`);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

for (const browserName of ["chromium", "webkit"]) {
  test(`the first arcade iframe and Close wait out a stale short-landscape picker box (${browserName})`, { timeout: 120000 }, async () => {
    const { browser, page } = await launch({ width: 844, height: 390, mobile: true, reducedMotion: "reduce", browserName });
    try {
      await openRoom(page);
      await page.getByRole("button", { name: /^Arcade/ }).tap();
      await settled(page, "arcade");
      const panel = page.locator('[data-room-panel="arcade"]');
      const tile = panel.getByRole("option", { name: "Count Dawn", exact: true });
      await tile.waitFor();
      // Freeze the outgoing box at the real click, after hit-testing the
      // picker. This simulates stale projection without moving the tile
      // before the browser delivers the input.
      await panel.evaluate((el) => {
        el.addEventListener("click", () => {
          const { width, height } = el.getBoundingClientRect();
          el.style.setProperty("width", width + "px");
          el.style.setProperty("height", height + "px");
        }, { capture: true, once: true });
      });
      await tile.tap();
      await panel.locator("[data-embed-player]").waitFor();
      const frame = panel.locator("iframe");
      const close = panel.getByRole("button", { name: "Close game and go back to the game list" });
      assert.equal(await frame.count(), 0, "the game must not mount in the picker-sized shell");
      assert.equal(await close.count(), 0, "Close must not be exposed at stale picker coordinates");
      await panel.evaluate((el) => {
        el.style.removeProperty("width");
        el.style.removeProperty("height");
      });
      await frame.waitFor();
      const { width, height } = await frame.boundingBox();
      assert.ok(width >= 400 && height >= 200, `first game frame ${width}×${height}`);
      assert.ok(Math.abs(width / height - 16 / 9) < 0.02, "first game frame stays 16:9");
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Fullscreen");
      await close.tap();
      await tile.waitFor();
      assert.equal(await frame.count(), 0, "Close immediately restores the picker and removes the game");
    } finally {
      await browser.close();
    }
  });
}

test("clicking a station in the 3D scene flies there and opens it", { timeout: 90000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800 });
  try {
    await openRoom(page);
    // Click the actual monitor surface: responsive framing and Overview zoom can move it.
    await page.waitForFunction(() => window.__roomScreenOf?.("computer-monitor-face"));
    const [x, y] = await page.evaluate(() => window.__roomScreenOf("computer-monitor-face"));
    assert.ok(x >= 0 && x < 1280 && y >= 0 && y < 800, "monitor is in the overview viewport");
    assert.ok(await page.evaluate(([x, y]) => document.elementFromPoint(x, y) instanceof HTMLCanvasElement, [x, y]),
      "the projected monitor is not covered by any HTML controls");
    await page.mouse.click(x, y);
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
    await observeNavigation(page, BASE, "preserve-other-query-params", () => page.goto(BASE + "/?ref=test", { waitUntil: "load" }));
    await page.locator("[data-mini-dotan]").waitFor();
    await page.getByRole("button", { name: /^explore$/i }).click();
    await page.waitForURL(/mode=explore/);
    await page.waitForSelector('[data-room][data-ready="true"]', { timeout: 60000 });
    assert.equal(await page.locator("#top").count(), 0, "the clean page is gone");
    await page.getByRole("group", { name: "Site mode" }).getByRole("button", { name: /^clean$/i }).click();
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

test("tabletop controller and lava lamp stay above the dock and the lamp can be thrown and reset", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 844, height: 390, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.waitForFunction(() => typeof window.__roomScreenOf === "function");
    const at = name => page.evaluate(n => window.__roomScreenOf(n), name);
    const contains = async ([x, y]) => page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest("canvas"), [x, y]);
    for (const name of ["controller", "desk-lava-lamp"]) assert.ok(await contains(await at(name)), name + " is not covered by the dock");
    const home = await at("desk-lava-lamp");
    const idle = await at("lava-wax-0");
    await sleep(400);
    assert.deepEqual(await at("lava-wax-0"), idle, "reduced motion keeps the wax still");
    const t = await touchSession(page);
    await t.down(1, home[0], home[1]);
    for (let i = 1; i <= 8; i++) {
      await t.move(1, home[0] - i * 5, home[1] - i * 6);
      await sleep(35);
    }
    await t.up(1);
    await page.waitForSelector('[data-room-reset="shown"]');
    const moved = await at("desk-lava-lamp");
    assert.ok(Math.hypot(moved[0] - home[0], moved[1] - home[1]) > 25);
    await page.getByRole("button", { name: "Reset room" }).tap();
    await page.waitForFunction(([x, y]) => {
      const p = window.__roomScreenOf("desk-lava-lamp");
      return p && Math.hypot(p[0] - x, p[1] - y) < 1;
    }, home);
    const pad = await at("controller");
    await t.down(2, pad[0], pad[1]);
    for (let i = 1; i <= 8; i++) {
      await t.move(2, pad[0] - i * 4, pad[1] - i * 6);
      await sleep(35);
    }
    await t.up(2);
    await page.waitForFunction(([x, y]) => {
      const p = window.__roomScreenOf("controller");
      return p && Math.hypot(p[0] - x, p[1] - y) > 12;
    }, pad);
    await page.getByRole("button", { name: "Reset room" }).tap();
    await page.waitForFunction(([x, y]) => {
      const p = window.__roomScreenOf("controller");
      return p && Math.hypot(p[0] - x, p[1] - y) < 1;
    }, pad);
    await shot(page, "table-props-landscape");
    await page.setViewportSize({ width: 390, height: 844 });
    // The viewport can report portrait before Fiber updates the projection used by the probe.
    // Wait for both projected props, not just one x coordinate that can match during resize.
    await page.waitForFunction(() => {
      const canvas = document.querySelector("[data-room-canvas] canvas");
      const rect = canvas?.getBoundingClientRect();
      if (innerWidth !== 390 || innerHeight !== 844 || !rect || rect.width >= rect.height) return false;
      return ["controller", "desk-lava-lamp"].every((name) => {
        const point = window.__roomScreenOf?.(name);
        return point && document.elementFromPoint(...point)?.closest("canvas") === canvas;
      });
    }, undefined, { timeout: 30000 });
    await sleep(250);
    await shot(page, "table-props-portrait");
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});

test("mobile embed actions never cover the project or game frame", { timeout: 180000 }, async () => {
  for (const browserName of ["chromium", "webkit"]) {
    const { browser, page, logs } = await launch({ browserName, width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
    try {
      await openRoom(page);
      await page.route(/^https:\/\/(count-dawn\.vercel\.app|react-node-url-mdata-fetch-dotanv\.netlify\.app)\//, (r) => r.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;background:#f7dfad"><button style="min-height:44px" onclick="this.textContent=Number(this.textContent)+1">0</button></body>',
      }));
      for (const kind of ["computer", "arcade"]) {
        await page.getByRole("button", {name: new RegExp("^" + kind + ":", "i")}).tap();
        await page.getByRole(kind === "arcade" ? "option" : "button", {name: kind === "arcade" ? "Count Dawn" : "Open project", exact: true}).tap();
        const station = page.locator('[data-room-panel="'+kind+'"]');
        const chrome = station.locator("[data-embed-chrome]");
        const iframe = station.locator("iframe");
        await iframe.waitFor();
        for (const [width, height] of [[390,844], [844,390]]) {
          await page.setViewportSize({width,height});
          await page.waitForFunction(({kind,width}) => {
            if (innerWidth !== width) return false;
            const p = document.querySelector('[data-room-panel="'+kind+'"]');
            if (!p || !p.querySelector("iframe")?.getBoundingClientRect().height) return false;
            return kind !== "computer" || p.getAttribute("data-desk-orientation") === (width < 640 ? "portrait" : "landscape");
          }, {kind,width});
          // Wait for the final portrait/landscape projection and read all rectangles
          // in that same frame. The previous projection can still be within the dock.
          const measured = await page.waitForFunction(({kind,width,height}) => {
            if (innerWidth !== width || innerHeight !== height) return false;
            const p = document.querySelector('[data-room-panel="'+kind+'"]');
            const f = p?.querySelector("iframe")?.getBoundingClientRect();
            const c = p?.querySelector("[data-embed-chrome]")?.getBoundingClientRect();
            const dock = document.querySelector('[aria-label="Room stations"]')?.getBoundingClientRect();
            const mode = document.querySelector('[data-mode-glass]')?.getBoundingClientRect();
            if (!(f && c && dock && mode && f.top >= c.bottom - 1 && f.right <= width + 1 && f.bottom <= dock.top + 1)) return false;
            if (kind === "computer" && width === 844 && (c.top > 20 || f.height < 250)) return false;
            if (kind === "arcade" && width === 844 && (f.width < 400 || f.height < 200)) return false;
            return [c, f, dock, mode].map((r) => r.toJSON());
          }, {kind,width,height}, { timeout: 6000 }).catch(async (err) => { throw new Error(JSON.stringify({browserName,kind,width,height,frame:await iframe.boundingBox(),chrome:await chrome.boundingBox(),viewport:await page.evaluate(() => [innerWidth, innerHeight, document.querySelector("canvas").getBoundingClientRect().toJSON()]),station:await station.evaluate(e=>[e.style.cssText,e.getBoundingClientRect().toJSON(),getComputedStyle(e.firstElementChild).gridTemplateRows])}), {cause:err}); });
          const [c,f,n,modeBounds] = await measured.jsonValue();
          await measured.dispose();
          assert.ok(c && f && n && modeBounds);
          assert.ok(c.y + c.height <= f.y + 1 && f.y + f.height <= n.y + 1, JSON.stringify({browserName,kind,width,c,f,n}));
          if (kind === "arcade") {
            // The previous projection can paint for one frame during a resize, even after
            // another frame was measured correctly. Prove the CSS keeps that frame in bounds.
            const staleGame = await station.evaluate((el) => {
              const prior = el.getAttribute("style");
              try {
                el.style.width = "950px";
                el.style.setProperty("--arcade-game-width", "950px");
                el.style.setProperty("--arcade-game-left", "100px");
                el.style.setProperty("--arcade-game-height", "720px");
                const f = el.querySelector("iframe").getBoundingClientRect();
                const host = el.getBoundingClientRect();
                const dock = document.querySelector('[aria-label="Room stations"]').getBoundingClientRect();
                return { right: f.right, hostRight: host.right, bottom: f.bottom, hostBottom: host.bottom, dock: dock.top, width: innerWidth };
              } finally { el.setAttribute("style", prior); }
            });
            assert.ok(staleGame.right <= staleGame.width + 1 && staleGame.hostRight <= staleGame.width + 1 &&
              staleGame.bottom <= staleGame.dock + 1 && staleGame.hostBottom <= staleGame.dock + 1, JSON.stringify(staleGame));
          }
          if (kind === "computer") {
            assert.ok(await chrome.getByRole("heading", { name: "URL Metadata Fetcher" }).isVisible());
            assert.deepEqual(await chrome.locator("button,a").evaluateAll((controls) => controls.map((e) => e.getAttribute("aria-label"))),
              ["Close project and go back to the project list", "Open in new tab", "Fullscreen"]);
          }
          if (kind === "computer" && width === 844) {
            // Simulate one stale tall frame while viewport CSS has already rotated.
            // No iframe may paint on the dock while R3F waits for its resize frame.
            const stale = await station.evaluate((el) => {
              const height = el.style.height;
              try {
                el.style.height = "700px";
                const f = el.querySelector("iframe").getBoundingClientRect();
                const host = el.getBoundingClientRect();
                const nav = document.querySelector('[aria-label="Room stations"]').getBoundingClientRect();
                const i = document.elementFromPoint(f.x + 16, nav.top + 2);
                return { bottom: f.bottom, host: host.bottom, dock: nav.top, coversDock: i === el.querySelector("iframe") };
              } finally { el.style.height = height; }
            });
            assert.ok(stale.bottom <= stale.dock + 1 && stale.host <= stale.dock + 1 && !stale.coversDock, JSON.stringify(stale));
          }
          if (kind === "computer") {
            assert.equal(await page.locator("[data-explore-header]").evaluate((e) =>
              e.inert && getComputedStyle(e).visibility === "hidden"), true);
            if (width === 844) {
              assert.ok(c.top <= 20 && f.height >= 250, JSON.stringify({ browserName, c, f }));
            }
          } else {
            assert.ok(modeBounds.bottom < c.top, JSON.stringify({ browserName, kind, width, modeBounds, chrome: c }));
          }
          if(kind === "arcade" && width === 844) {
            assert.ok(f.width >= 400 && f.height >= 200, JSON.stringify(f));
            assert.ok(Math.abs(f.width / f.height - 16 / 9) < 0.02, JSON.stringify(f));
          }
          for(const btn of await chrome.locator("button,a").all()) {
            const b=await btn.boundingBox();
            assert.ok(b && b.width >= 44 && b.height >= 44, JSON.stringify({browserName,kind,width,b}));
            assert.equal(await btn.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true);
          }
          // An OOP iframe's own button is stationary even while the outer projection
          // is settling. Wait for the parent-space hit target, not just the child layout.
          await page.evaluate(async (kind) => {
            const panel = document.querySelector('[data-room-panel="'+kind+'"]');
            let old = [], stable = 0;
            const end = performance.now() + 3500;
            while (performance.now() < end) {
              await new Promise(requestAnimationFrame);
              const box = panel.querySelector("iframe").getBoundingClientRect();
              const next = [box.x, box.y, box.width, box.height];
              stable = box.height > 0 && next.every((v,i) => Math.abs(v - old[i]) < 0.25) ? stable + 1 : 0;
              if (stable >= 4) return;
              old = next;
            }
            throw new Error("Embedded screen did not settle after rotation");
          }, kind);
          const top=station.frameLocator("iframe").locator("button");
          const presses = Number(await top.textContent());
          await top.tap();
          // A touch click is dispatched asynchronously in the embedded document; wait for a new
          // activation on every orientation rather than reading the first orientation's result.
          await station.frameLocator("iframe").getByRole("button", { name: String(presses + 1), exact: true }).waitFor({ timeout: 5000 }).catch(async (error) => {
            const b = await top.boundingBox();
            const probe = await page.evaluate(({b, kind}) => {
              const root = document.querySelector('[data-room-panel="'+kind+'"]');
              const pt = b ? document.elementFromPoint(b.x + b.width/2,b.y + b.height/2) : null;
              const f = root?.querySelector('iframe');
              return { hit: pt?.outerHTML?.slice(0,280), iframe: f?.getBoundingClientRect().toJSON(), shell:f?.parentElement.getBoundingClientRect().toJSON(), host:root?.getBoundingClientRect().toJSON(), position:root?.style.cssText, grid:getComputedStyle(f?.parentElement).gridTemplateRows, inert:root?.inert };
            }, {b,kind});
            throw new Error(JSON.stringify({browserName,kind,width,height,b,probe,text:await top.textContent()}), {cause:error});
          });
          await shot(page,"embed-chrome-"+browserName+"-"+kind+"-"+width);
        }
        await station.getByRole("button", {name:new RegExp("^Close "+(kind==="arcade"?"game":"project"))}).tap();
        await iframe.waitFor({state:"detached"});
        await page.getByRole("button",{name:"Back",exact:true}).tap();
        await settled(page,"overview");
        await page.setViewportSize({width:390,height:844});
      }
      assert.deepEqual(realErrors(logs),[]);
    } finally { await browser.close(); }
  }
});

test("lava moves in the desktop lamp without WebGL shader errors", { timeout: 150000 }, async (t) => {
  for (const browserName of ["chromium", "webkit"]) {
    const { close, page, logs } = await launch({ browserName, width: 390, height: 844, mobile: true, signal: t.signal });
    try {
      await openRoom(page);
      await page.waitForFunction(() => window.__roomScreenOf?.("lava-wax-0"));
      const motion = await page.evaluate(() => new Promise(resolve => {
        const start = window.__roomScreenOf("lava-wax-0");
        let lastFrame = performance.now(), simulated = 0, frames = 0, max = 0, raf;
        // stepWax advances at most 1/30s per rendered frame. Limit simulated
        // time to detect missing motion, and still fail if frames are starved.
        const finish = (reason) => {
          clearTimeout(watchdog);
          cancelAnimationFrame(raf);
          resolve({ reason, simulated, frames, max });
        };
        const watchdog = setTimeout(() => finish("frame starvation"), 75000);
        const sample = (now) => {
          simulated += Math.min(1 / 30, Math.max(0, (now - lastFrame) / 1000));
          lastFrame = now;
          frames++;
          const p = window.__roomScreenOf?.("lava-wax-0");
          if (p) max = Math.max(max, Math.hypot(p[0] - start[0], p[1] - start[1]));
          if (max > 2) finish("motion observed");
          else if (simulated >= 2.5) finish("no motion");
          else raf = requestAnimationFrame(sample);
        };
        raf = requestAnimationFrame(sample);
      }));
      assert.ok(motion.max > 2, browserName + ": " + JSON.stringify(motion));
      assert.deepEqual(realErrors(logs), [], browserName);
    } finally { await close(); }
  }
});

test("room sound unlocks on gesture, plays contact audio, and respects mute", { timeout: 240000 }, async (t) => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800 });
  try {
    // This scenario drives several real-time physics interactions on software-rendered CI.
    // Give the whole scenario room to run, but keep a missed signal bounded by phase.
    page.setDefaultTimeout(30000);
    await page.addInitScript(() => {
      window.__testSound = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.__testSound.push([this.buffer.duration, this.playbackRate.value]);
        return start.apply(this, args);
      };
    });
    t.diagnostic("audio phase: scene ready");
    await openRoom(page);
    await page.waitForFunction(() => typeof window.__roomScreenOf === "function");
    assert.deepEqual(await page.evaluate(() => window.__testSound), []);
    const ball = await page.evaluate(() => window.__roomScreenOf("ball"));
    t.diagnostic("audio phase: gesture unlock and contact sounds");
    await page.mouse.click(...ball);
    await page.waitForFunction(() => window.__testSound.length >= 2, undefined, { timeout: 30000 });
    const mix = await page.evaluate(() => window.__testSound);
    assert.ok(mix.some(([duration]) => Math.abs(duration - .13) < .004));
    assert.ok(mix.some(([duration]) => Math.abs(duration - .18) < .004));
    t.diagnostic("audio phase: drag, cord snap, then bulb shatter");
    const lamp = await page.evaluate(() => window.__roomScreenOf("lamp-mid"));
    await page.mouse.move(lamp[0], lamp[1] + 8);
    await page.mouse.down();
    for (let i = 1; i <= 18; i++) {
      await page.mouse.move(lamp[0], lamp[1] + 8 + i * 14);
      await sleep(30);
    }
    await sleep(1900);
    await page.mouse.up();
    await page.waitForFunction(() => window.__testSound.some(([duration]) => Math.abs(duration - .43) < .004), undefined, { timeout: 30000 });
    const breakage = await page.evaluate(() => window.__testSound);
    const snap = breakage.findIndex(([duration]) => Math.abs(duration - .19) < .004);
    const shatter = breakage.findIndex(([duration]) => Math.abs(duration - .43) < .004);
    assert.ok(snap >= 0 && shatter > snap, "cord snaps before the bulb shatters");
    t.diagnostic("audio phase: volume and mute controls");
    const sound = page.getByRole("button", { name: "Room sound settings" });
    await sound.click();
    const slider = page.getByRole("slider", { name: "Volume" });
    const before = Number(await slider.inputValue());
    await slider.press("ArrowRight");
    assert.equal(Number(await slider.inputValue()), before + 1);
    assert.equal(await attr(page, "station"), "overview", "using the sound slider does not pan to another station");
    await page.getByRole("checkbox", { name: "Mute room sounds" }).check();
    await sound.click();
    const mutedAt = await page.evaluate(() => window.__testSound.length);
    await page.mouse.click(...ball);
    await sleep(650);
    assert.equal(await page.evaluate(() => window.__testSound.length), mutedAt);
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});

test("Explore uses native desktop pointer and grab feedback while Clean keeps its optional decoration", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1280, height: 800, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const canvas = room(page).locator("canvas").first();
    const style = () => canvas.evaluate(el => getComputedStyle(el).cursor);
    assert.notEqual(await style(), "none", "native cursor is not suppressed in Man Cave");
    assert.equal(await page.locator("[data-site-cursor]").count(), 0, "no animated mouse follower can add latency in the 3D scene");
    await page.waitForFunction(() => typeof window.__roomScreenOf === "function", null, { timeout: 15000 });
    const at = (key) => page.evaluate(name => window.__roomScreenOf(name), key);
    const monitor = await at("computer-monitor-face");
    assert.ok(monitor, "uses the actual projected computer mesh");
    await page.mouse.move(...monitor);
    await page.waitForFunction(() => document.querySelector("[data-room] canvas").style.cursor === "pointer", null, { timeout: 15000 });

    const ball = await at("ball");
    assert.ok(ball, "uses the actual projected basketball");
    await page.mouse.move(...ball);
    await page.waitForFunction(() => document.querySelector("[data-room] canvas").style.cursor === "grab", null, { timeout: 15000 });
    await page.mouse.down();
    await page.mouse.move(ball[0] + 36, ball[1] - 12, { steps: 4 });
    await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-room] canvas")).cursor === "grabbing", null, { timeout: 15000 });
    assert.equal(await style(), "grabbing");
    assert.equal(await page.locator("body").evaluate(el => el.style.cursor), "", "mesh hover or grab never changes the cursor outside the room canvas");
    await page.mouse.up();

    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const decoration = page.locator("[data-site-cursor]");
    await decoration.waitFor({ state: "attached" });
    await page.mouse.move(720, 210);
    await decoration.waitFor({ state: "visible" });
    assert.equal(await page.locator("html").getAttribute("data-clean-cursor"), "");
    await page.emulateMedia({ forcedColors: "active" });
    await decoration.waitFor({ state: "hidden" });
    assert.notEqual(await page.locator("main").evaluate(el => getComputedStyle(el).cursor), "none", "forced colors retain the OS cursor");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});
