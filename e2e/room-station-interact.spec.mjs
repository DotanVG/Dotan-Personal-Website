// Man Cave station, Liquid Glass, and workspace interactions. Test journeys remain intact.
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, shot, sleep, touchSession } from "./lib.mjs";

import { reset, attr, at, openRoom, drag, dist, waitForLiveFrameInput } from "./room-interaction-helpers.mjs";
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
    await page.waitForFunction((x) => Math.abs(window.__roomScreenOf("wheel-station-arcade")[0] - x) < 2, initial[0]);
    // The widest permitted framing is the new default. Zoom in before checking that drag still pans.
    await t.down(21, 118, 470);
    await t.down(22, 272, 470);
    await t.move(21, 62, 470);
    await t.move(22, 328, 470);
    await t.up(21);
    await t.up(22);
    await page.waitForFunction((x) => window.__roomScreenOf("wheel-station-arcade")[0] < x - 65, initial[0]);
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
    const clean = page.getByRole("group", { name: "Site mode" }).getByRole("button", { name: /^clean$/i });
    await clean.waitFor({ state: "visible" });
    assert.equal(await page.locator("[data-room-hint]").count(), 0, "Overview has no instruction overlay");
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
    await page.getByRole("tab", { name: "Projects", exact: true }).tap();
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

async function scrollReadmeText(activeDeskOrientation, textLocator) {
  try {
    await textLocator().scrollIntoViewIfNeeded();
  } catch (error) {
    // Live README refresh can replace a node after Playwright resolved its locator.
    // Reacquire once in the same active orientation; all other errors still fail.
    if (!(error instanceof Error) || !error.message.includes("scrollIntoViewIfNeeded: Element is not attached to the DOM")) throw error;
    await activeDeskOrientation.waitFor();
    await textLocator().scrollIntoViewIfNeeded();
  }
}

for (const browserName of ["chromium", "webkit"]) test(`native desk formats a real GitHub README with confined media (${browserName})`, { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, touch: true, reducedMotion: "reduce", browserName });
  try {
    const remote = [];
    page.on("request", (request) => {
      if (/^https:\/\/([a-z.]+\.)?(?:github(?:usercontent)?\.com|shields\.io)\//i.test(request.url())) remote.push(request.url());
    });
    // The Markdown is already a production snapshot. Keep exact request destinations
    // and real image decoding, without making layout depend on three multi-MB CDN files.
    await page.route(/^https:\/\/raw\.githubusercontent\.com\/DotanVG\/video-director-skill\/HEAD\/examples\/(?:trailer-16x9|trailer-9x16|countdown-platforms-16x9)\.gif$/, (route) => {
      const portrait = route.request().url().endsWith("/trailer-9x16.gif");
      const path = fileURLToPath(new URL(portrait ? "./fixtures/readme-media/portrait.gif" : "./fixtures/readme-media/landscape.gif", import.meta.url));
      return route.fulfill({ path, contentType: "image/gif" });
    });
    await openRoom(page);
    await page.getByRole("button", { name: /^Computer:/ }).tap();
    await page.getByRole("tab", { name: "Projects", exact: true }).tap();
    await page.locator('button[data-desk-source="https://github.com/DotanVG/video-director-skill"]').press("Enter");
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
      return img && img.complete && img.naturalWidth === 640;
    }, null, { timeout: 30000 });
    await readme.getByRole("heading", { name: /Video Director/i, level: 5 }).waitFor({ state: "attached" });
    const activeDesk = page.locator('[data-room-panel="computer"][data-desk-position="active"]');
    for (const [width, height, orientation] of [[390, 844, "portrait"], [844, 390, "landscape"]]) {
      if (width !== 390) await page.setViewportSize({ width, height });
      // The DOM is intentionally retained during orientation changes. Wait for the
      // projected desktop to catch up, not just for the README nodes to still exist.
      const deskInOrientation = activeDesk.and(page.locator(`[data-desk-orientation="${orientation}"]`));
      await deskInOrientation.waitFor();
      await scrollReadmeText(deskInOrientation, () => deskInOrientation
        .locator('[data-desk-readme="video-director-skill"]').getByText(/HyperFrames/i).first());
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
    await page.getByRole("button", { name: "Back to list", exact: true }).tap();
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
      const tab = page.getByRole("tab", { name: "Projects", exact: true });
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
          const linkedIn = panel.getByRole("tab", { name: "LinkedIn", exact: true });
          await linkedIn.tap();
          assert.equal(await linkedIn.getAttribute("aria-selected"), "true");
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
      const linkedIn = page.getByRole("tab", { name: "LinkedIn", exact: true });
      await linkedIn.tap();
      const back = page.getByRole("button", { name: "Back", exact: true });
      await back.tap();
      await overview.locator("#desk-tab-linkedin").waitFor();
      assert.equal(await overview.locator("#desk-tab-linkedin").getAttribute("aria-selected"), "true");
      await page.setViewportSize({ width: 390, height: 844 });
      await desk.tap();
      await linkedIn.waitFor();
      assert.equal(await linkedIn.getAttribute("aria-selected"), "true");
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
    await page.getByRole("tab", { name: "LinkedIn", exact: true }).click();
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
    const selected = page.getByRole("tab", { name: "LinkedIn", exact: true });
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
      assert.equal(await panel.getByRole("tabpanel", { name: "LinkedIn", exact: true }).count(), 1);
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
        function controls(y,buttons,fixtureFinal=false){parent.postMessage({type:"dv-arcade",v:1,kind:"controls",x:0,y,buttons,fixtureFinal},${parentOrigin}); diag.packets++}
        let heartbeat;
        window.wire = [];
        const diag = window.fixtureDiag = { clicks: 0, packets: 0, probes: 0 };
        addEventListener("message", e => {
          if(e.source!==parent || e.origin!==${parentOrigin} || e.data?.type!=="dv-arcade" || e.data.v!==1) return;
          if(e.data.kind==="input-probe"){diag.probes++;parent.postMessage({type:"dv-arcade",v:1,kind:"input-ready",nonce:e.data.nonce},${parentOrigin});}
          if(e.data.kind==="input-state") window.wire.push(e.data.buttons);
        });
        const hold = document.getElementById("hold");
        hold.addEventListener("click", () => {
          diag.clicks++;
          if (heartbeat !== undefined) return;
          controls(1,2);
          heartbeat = setInterval(() => controls(1,2), 100);
        });
        // Simulate a lost release: stop input packets without sending neutral.
        hold.addEventListener("fixture:lose-release", () => {
          clearInterval(heartbeat);
          if (heartbeat !== undefined) controls(1,2,true);
        });
      </script>`,
    }));
    await page.getByRole("button", { name: /^Arcade:/ }).tap();
    await page.getByRole("option", { name: "Count Dawn", exact: true }).tap();
    const frame = page.frameLocator('[data-room-panel="arcade"] iframe');
    const hold = frame.getByRole("button", {name:"Move up and press B"});
    // Observe actual mirrored state in the messages' task, after the cabinet
    // receiver has run. A delayed rAF poll can otherwise miss it when the
    // first rendered frame already expires the watchdog.
    await page.locator('[data-room-panel="arcade"] iframe').evaluate((iframe) => {
      const origin = new URL(iframe.src).origin;
      window.__cabinetFixture = { held: false, finalHeld: false, matching: 0, latest: null };
      addEventListener("message", (event) => {
        const packet = event.data;
        if (event.source !== iframe.contentWindow || event.origin !== origin ||
            packet?.type !== "dv-arcade" || packet.v !== 1 || packet.kind !== "controls" ||
            packet.y !== 1 || packet.buttons !== 2) return;
        window.__cabinetFixture.matching++;
        const actual = window.__roomArcade?.();
        window.__cabinetFixture.latest = actual;
        if (!actual || actual.y !== 1 || actual.buttons !== 2) return;
        window.__cabinetFixture.held = true;
        if (packet.fixtureFinal === true) window.__cabinetFixture.finalHeld = true;
      });
    });
    await hold.tap();
    try {
      await page.waitForFunction(() => window.__cabinetFixture.held);
    } catch (error) {
      if (error?.name === "TimeoutError") {
        const snapshot = await Promise.race([
          Promise.allSettled([
            hold.evaluate(() => window.fixtureDiag, undefined, { timeout: 500 }),
            page.evaluate(() => ({
              observed: window.__cabinetFixture,
              actual: window.__roomArcade?.(),
              connected: !!document.querySelector('[data-room-panel="arcade"] [data-cabinet-connected="true"]'),
            })),
          ]),
          sleep(750).then(() => "diagnostic budget exceeded"),
        ]);
        console.error("cabinet initial hold diagnostic:", JSON.stringify(snapshot));
      }
      throw error;
    }
    // The fixture drops the release; one final held packet identifies the
    // transition under test without ever sending a neutral packet.
    await hold.dispatchEvent("fixture:lose-release");
    await page.waitForFunction(() => window.__cabinetFixture.finalHeld);
    await page.waitForFunction(() => window.__roomArcade().y === 0 && window.__roomArcade().buttons === 0);
    const actions = page.locator('[data-room-panel="arcade"] [data-cabinet-connected="true"] [data-play-button]');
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
  // Desktop software rendering can take longer through two stations and their return trips.
  // Keep the mobile and individual action deadlines; only widen the desktop journey budget.
  test(`Computer tabs and Whiteboard tools stay reachable without the Explore header at ${width}x${height}`, { timeout: mobile ? 120000 : 180000 }, async () => {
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
