import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, touchSession } from "./lib.mjs";

for (const mobile of [false, true]) {
  test(`Inception: three explicit nested rooms with real Projects and Arcade (${mobile ? "touch" : "keyboard"})`, { timeout: 240000 }, async () => {
    const { browser, page, logs } = await launch({ width: mobile ? 390 : 1440, height: mobile ? 844 : 900, mobile, reducedMotion: "reduce", consent: "granted", init: () => {
      if (window.top === window) localStorage.setItem("dv-consent", JSON.stringify({ v: 2, analytics: "granted", at: "2026-12-05T00:00:00.000Z" }));
    } });
    const nestedAnalytics = [];
    page.on("request", (request) => {
      if (!/googletagmanager|google-analytics|provesrc|\/_vercel\//.test(request.url())) return;
      try { if (request.frame().parentFrame()) nestedAnalytics.push(request.url()); } catch { /* no document */ }
    });
    const press = (target) => mobile ? target.tap() : target.press("Enter");
    try {
      const embedHeaders = (await page.request.get(BASE + "/inception")).headers();
      assert.equal(embedHeaders["x-frame-options"], "SAMEORIGIN");
      assert.match(embedHeaders["content-security-policy"], /frame-src [^;]*'self'; frame-ancestors 'self'/);
      for (const path of ["/", "/privacy"]) assert.equal((await page.request.head(BASE + path)).headers()["x-frame-options"], "DENY");
      await page.route("https://count-dawn.vercel.app/**", (route) => route.fulfill({
        contentType: "text/html", body: "<!doctype html><h1>Inner arcade fixture</h1>",
      }));
      await page.goto(BASE + "/?mode=explore");
      await page.locator("[data-room][data-ready=true]").waitFor();
      const parents = [];
      let room = page;
      for (let depth = 0; depth < 3; depth++) {
        await press(room.getByRole("button", { name: /^Computer/ }));
        await room.getByRole("tab", { name: "Projects", exact: true }).waitFor();
        const tabs = room.getByRole("tab");
        assert.deepEqual(await tabs.allTextContents(), ["Projects", "LinkedIn", "Inception"]);
        const projects = room.getByRole("tab", { name: "Projects", exact: true });
        assert.equal(await projects.getAttribute("aria-selected"), "true");
        const panel = room.getByRole("tabpanel", { name: "Projects" });
        assert.equal(await panel.locator("[data-github-profile] + section").getAttribute("aria-label"), "Contributions");
        assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
        assert.equal(await room.locator("iframe").count(), 0, "no automatic child");
        if (depth === 0) {
          const githubSource = room.locator('button[data-desk-source="https://github.com/DotanVG/video-director-skill"]');
          assert.equal(await githubSource.count(), 1);
          await press(githubSource);
          const readme = room.locator('[data-desk-readme="video-director-skill"]');
          await readme.getByRole("heading", { name: "README", exact: true }).waitFor();
          assert.ok(await readme.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
          await press(room.getByRole("button", { name: "Back to list", exact: true }));
          await projects.focus();
          if (mobile) {
            const chartImage = panel.getByRole("img", { name: /Contribution calendar/ });
            await chartImage.scrollIntoViewIfNeeded();
            const chart = await chartImage.boundingBox();
            assert.ok(chart);
            const touch = await touchSession(page);
            const y = chart.y + chart.height / 2;
            await touch.down(1, chart.x + chart.width * .8, y);
            await touch.move(1, chart.x + chart.width * .13, y);
            await touch.up(1);
          } else await projects.press("ArrowRight");
          await room.getByRole("tabpanel", { name: "LinkedIn" }).waitFor();
        }
        await press(room.getByRole("tab", { name: "Inception", exact: true }));
        const frameHost = room.getByRole("tabpanel", { name: "Inception" }).locator("iframe");
        const next = frameHost.contentFrame();
        assert.ok(await frameHost.evaluate((frame) => {
          const screen = frame.closest("[data-desk-view]").getBoundingClientRect();
          const view = frame.getBoundingClientRect();
          return view.left >= screen.left - 1 && view.right <= screen.right + 1;
        }), "focus never scrolls the iframe outside the monitor");
        await next.locator("[data-room][data-ready=true]").waitFor();
        assert.equal(await room.getByRole("button", { name: /Open personal site/ }).count(), 0);
        assert.deepEqual(await room.getByRole("tab").allTextContents(), ["Projects", "LinkedIn", "Inception"]);
        assert.equal(await room.locator("[data-inception-pong]").count(), 0);
        assert.equal(await next.locator("script[src*='_vercel']").count(), 0);
        assert.equal(await next.locator("body").evaluate((el) => el.scrollWidth <= document.documentElement.clientWidth + 1), true);
        parents.push({ room, frameHost, next });
        room = next;
      }
      await press(room.getByRole("button", { name: /^Arcade/ }));
      await room.locator("[data-arcade-view=picker]:visible").waitFor();
      const countDawn = room.getByRole("option", { name: "Count Dawn", exact: true });
      await countDawn.waitFor();
      assert.ok(await room.getByRole("option").count() > 1);
      await press(countDawn);
      await room.locator('iframe[title*="Count Dawn"]').contentFrame().getByRole("heading", { name: "Inner arcade fixture" }).waitFor();
      assert.equal(await room.locator("[data-inception-pong]").count(), 0);
      await press(room.getByRole("button", { name: "Back", exact: true }));
      await room.locator('[data-room][data-station="overview"][data-settled="true"]').waitFor();
      for (const { room: parent, frameHost, next } of parents.reverse()) {
        if (mobile) await press(parent.getByRole("tab", { name: "Projects", exact: true }));
        else {
          const overview = next.locator('[data-room][data-station="overview"][data-settled="true"]');
          if (!(await overview.isVisible())) {
            await next.locator("body").press("Escape");
            await overview.waitFor();
            assert.equal(await frameHost.count(), 1, "first Escape closes the current station, not its parent frame");
          }
          await next.locator("body").press("Escape");
        }
        await frameHost.waitFor({ state: "detached" });
        const launcher = parent.getByRole("tab", { selected: true });
        await launcher.waitFor();
        await launcher.evaluate((el) => {
          if (el.ownerDocument.activeElement === el) return;
          return new Promise((done, fail) => {
            const end = performance.now() + 2000;
            const check = () => el.ownerDocument.activeElement === el ? done() : performance.now() > end ? fail(new Error("Missing focus restore")) : requestAnimationFrame(check);
            check();
          });
        });
      }
      assert.deepEqual(nestedAnalytics, []);
      assert.deepEqual(realErrors(logs), []);
      await press(page.getByRole("button", { name: /^Arcade/ }));
      await page.locator("[data-arcade-view=picker]:visible").waitFor();
    } finally {
      await browser.close();
    }
  });
}


// This covers the quick, real touch after a horizontal swipe that previously
// lost its click when the touched graph was replaced at pointerup.
test("Inception: immediate compact tab tap works after a native horizontal swipe", { timeout: 120000 }, async () => {
  const { browser, page, logs } = await launch({ width: 320, height: 568, mobile: true, reducedMotion: "reduce" });
  try {
    await page.goto(BASE + "/?mode=explore");
    await page.locator("[data-room][data-ready=true]").waitFor();
    await page.getByRole("button", { name: /^Computer/ }).tap();
    await page.locator('button[data-desk-source="https://github.com/DotanVG/video-director-skill"]').tap();
    const readme = page.locator('[data-desk-readme="video-director-skill"]');
    await readme.getByRole("heading", { name: "README", exact: true }).waitFor();
    assert.ok(await readme.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await page.getByRole("button", { name: "Back to list", exact: true }).tap();
    const projects = page.getByRole("tabpanel", { name: "Projects" });
    const chartImage = projects.getByRole("img", { name: /Contribution calendar/ });
    await chartImage.scrollIntoViewIfNeeded();
    const chart = await chartImage.boundingBox();
    assert.ok(chart);
    const touch = await touchSession(page);
    const y = chart.y + chart.height / 2;
    await touch.down(1, chart.x + chart.width * .8, y);
    await touch.move(1, chart.x + chart.width * .13, y);
    await touch.up(1);
    await page.getByRole("tabpanel", { name: "LinkedIn" }).waitFor();
    await page.getByRole("tab", { name: "Inception", exact: true }).tap();
    const child = page.getByRole("tabpanel", { name: "Inception" }).locator("iframe").contentFrame();
    await child.locator("[data-room][data-ready=true]").waitFor();
    assert.equal(await page.getByRole("button", { name: /Open personal site/ }).count(), 0);
    assert.ok(await child.locator("body").evaluate((el) => el.scrollWidth <= document.documentElement.clientWidth + 1));
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("Inception: Safari-engine portrait mounts Explore and its native Clean control works", { timeout: 120000 }, async (t) => {
  // Separate from the Chromium/CDP gesture tests; opt in where WebKit is installed.
  if (!process.env.E2E_INCEPTION_WEBKIT) return t.skip("WebKit opt-in required");
  const { browser, page } = await launch({ width: 390, height: 844, mobile: true, browserName: "webkit", reducedMotion: "reduce" });
  try {
    await page.goto(BASE + "/?mode=explore");
    await page.locator("[data-room][data-ready=true]").waitFor();
    await page.getByRole("button", { name: /^Computer/ }).tap();
    assert.equal(await page.locator("iframe").count(), 0);
    await page.getByRole("tab", { name: "Inception", exact: true }).tap();
    const host = page.getByRole("tabpanel", { name: "Inception" }).locator("iframe");
    const next = host.contentFrame();
    await next.locator("[data-room][data-ready=true]").waitFor();
    await next.getByRole("group", { name: "Site mode" }).getByRole("button", { name: /^clean$/i }).tap();
    await next.locator("#projects").waitFor();
    assert.equal(await page.getByRole("tab", { name: "Inception", selected: true }).count(), 1);
    await page.getByRole("tab", { name: "Projects", exact: true }).tap();
    await host.waitFor({ state: "detached" });
  } finally {
    await browser.close();
  }
});
