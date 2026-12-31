import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { BASE } from "./lib.mjs";

test("the hero contact link receives clicks on short desktops", async (t) => {
  const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === new URL(BASE).origin ? route.continue() : route.abort(),
  );
  await page.goto(BASE);
  await page.locator('[data-dvc="reject"]').click();
  await page.locator("[data-dv-consent]").waitFor({ state: "detached" });
  const contact = page.locator('[data-hero-ctas][data-settled] a[href$="#contact"]');
  await contact.waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await contact.evaluate((link) => {
    const { x, y, width, height } = link.getBoundingClientRect();
    return link.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  }), "another element covers the center of the contact link");
  await contact.click();
  await page.waitForURL("**/#contact");
  await page.waitForFunction(() => {
    const rect = document.getElementById("contact")?.getBoundingClientRect();
    return rect && rect.top < innerHeight && rect.bottom > 0;
  });
});
