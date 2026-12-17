import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, touchSession } from "./lib.mjs";

test("Clean Liquid Glass switch fits a narrow phone and changes views by touch and keyboard", async () => {
  const { browser, page, logs } = await launch({ width: 320, height: 720, mobile: true, reducedMotion: "reduce" });
  try {
    await page.goto(BASE, { waitUntil: "networkidle" });
    const group = page.getByRole("group", { name: "Site mode" });
    const clean = group.getByRole("button", { name: "Clean" });
    const explore = group.getByRole("button", { name: "Explore" });
    const theme = page.getByRole("button", { name: /dark mode/i }).first();
    await group.waitFor();
    const b = await group.boundingBox();
    const mb = await page.getByRole("button", { name: "Toggle menu" }).boundingBox();
    assert.ok(b.x >= 0 && b.x + b.width <= mb.x && mb.x + mb.width <= 321);
    assert.ok(b.height >= 44);
    assert.equal(await clean.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".room-lens").evaluate((el) => getComputedStyle(el).transitionDuration), "0s");
    if (await theme.count()) assert.ok((await theme.boundingBox()).x >= b.x + b.width - 1);

    const input = await touchSession(page);
    await input.down(1, b.x + b.width / 4, b.y + b.height / 2);
    await input.move(1, b.x + b.width / 4, 240);
    await page.locator('[data-mode-glass][data-sliding]').waitFor();
    assert.equal(await group.locator(".room-lens [data-glass-host], .room-lens canvas").count(), 0,
      "the moving glass must not re-render refracted copies of the labels");
    await input.move(1, b.x + b.width * 0.78, 355); // Just above the middle of a 720px screen.
    assert.equal(await group.evaluate((el) => el.hasAttribute("data-sliding")), true);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await input.up(1);
    await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
    await page.getByRole("button", { name: "Clean view", exact: true }).click({ timeout: 20000 });
    await page.waitForURL((url) => !url.searchParams.has("mode"));
    const backRail = await group.boundingBox();
    await input.down(2, backRail.x + backRail.width / 4, backRail.y + backRail.height / 2);
    await input.move(2, backRail.x + backRail.width * 0.78, 410);
    await group.locator(".room-lens").waitFor();
    await input.up(2);
    assert.equal(await clean.getAttribute("aria-pressed"), "true");
    assert.equal(new URL(page.url()).searchParams.has("mode"), false);
    await explore.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
    assert.deepEqual(realErrors(logs).filter((m) => m.startsWith("pageerror:")), []);
  } finally { await browser.close(); }
});

test("Clean mode glass fits iPhone-style WebKit portrait and landscape; taps navigate both ways", async () => {
  const { browser, page } = await launch({ width: 390, height: 844, mobile: true, browserName: "webkit" });
  try {
    await page.goto(BASE, { waitUntil: "networkidle" });
    const group = page.getByRole("group", { name: "Site mode" });
    for (const [width, height] of [[390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await group.waitFor();
      const rail = await group.boundingBox();
      const menu = await page.getByRole("button", { name: "Toggle menu" }).boundingBox();
      assert.ok(rail.x >= 0 && rail.x + rail.width <= menu.x && menu.x + menu.width <= width + 1);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    await pet.waitFor();
    const started = Date.now();
    const request = page.waitForRequest((req) => req.isNavigationRequest() && new URL(req.url()).searchParams.get("mode") === "explore").catch(() => null);
    await group.getByRole("button", { name: "Explore" }).tap();
    await page.locator("[data-mode-pending=explore]").waitFor({ timeout: 1800 });
    assert.equal(await group.getByRole("button", { name: "Explore" }).getAttribute("aria-pressed"), "true");
    const animation = await pet.evaluate((el) => getComputedStyle(el, "::before").animationName);
    assert.notEqual(animation, "none", "the vortex animation is playing");
    assert.equal(new URL(page.url()).searchParams.has("mode"), false, "let the jump play before navigation");
    assert.ok(await request);
    assert.ok(Date.now() - started < 2000, "the intro cannot hold navigation for two seconds");
    await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
    await page.getByRole("button", { name: "Clean view", exact: true }).tap({ timeout: 25000 });
    await page.waitForURL((url) => !url.searchParams.has("mode"));
  } finally { await browser.close(); }
});

test("releasing a fully dragged lens never returns it to Clean before the jump", async () => {
  const { browser, page } = await launch({ width: 390, height: 844, mobile: true });
  try {
    await page.goto(BASE, { waitUntil: "networkidle" });
    const group = page.getByRole("group", { name: "Site mode" });
    await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").waitFor();
    const bounds = await group.boundingBox();
    const input = await touchSession(page);
    await input.down(1, bounds.x + bounds.width / 4, bounds.y + bounds.height / 2);
    await input.move(1, bounds.x + bounds.width - 2, 220);
    const lens = group.locator(".mode-glass-lens");
    const x = () => lens.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
    const end = await x();
    assert.ok(end >= bounds.width / 2 - 1);
    await input.up(1);
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => ok())));
      assert.ok(await x() >= end - 1, "the lens must not snap or ease toward Clean during departure");
    }
    await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
  } finally { await browser.close(); }
});
