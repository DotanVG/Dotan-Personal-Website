import { test } from "node:test";
import assert from "node:assert/strict";
import { launch, realErrors, shot } from "./lib.mjs";
import { waitForLiveFrameInput, room, reset, at, openRoom, drag } from "./room-interact-lib.mjs";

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

test("native desk reads a real README without loading remote content", { timeout: 240000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, touch: true, reducedMotion: "reduce" });
  try {
    const remote = [];
    page.on("request", (request) => {
      if (/^https:\/\/([a-z.]+\.)?github(?:usercontent)?\.com\//i.test(request.url())) remote.push(request.url());
    });
    await openRoom(page);
    await page.getByRole("button", { name: /^Computer:/ }).tap();
    await page.getByRole("tab", { name: "GitHub", exact: true }).tap();
    await page.getByRole("region", { name: "Top repositories" }).getByRole("button", { name: "video-director-skill", exact: true }).press("Enter");
    const readme = page.locator('[data-desk-readme="video-director-skill"]');
    await readme.getByRole("heading", { name: "README", exact: true }).waitFor();
    assert.match(await readme.innerText(), /HyperFrames/i);
    assert.equal(await readme.locator("img, iframe, a, script").count(), 0);
    assert.deepEqual(remote, [], "README is already stored with the site; visitors never fetch it from GitHub");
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
