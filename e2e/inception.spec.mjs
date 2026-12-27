import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, touchSession } from "./lib.mjs";

for (const mobile of [false, true]) {
  test(`Inception: a single nested room with Pong (${mobile ? "touch" : "keyboard"})`, { timeout: 120000 }, async () => {
    const { browser, page } = await launch({ width: mobile ? 390 : 1440, height: mobile ? 844 : 900, mobile, reducedMotion: "reduce" });
    try {
      const embedHeaders = (await page.request.get(BASE + "/inception")).headers();
      assert.equal(embedHeaders["x-frame-options"], "SAMEORIGIN");
      assert.match(embedHeaders["content-security-policy"], /frame-src 'none'; frame-ancestors 'self'/);
      assert.equal((await page.request.head(BASE + "/")).headers()["x-frame-options"], "DENY");
      await page.goto(BASE + "/?mode=explore");
      await page.locator("[data-room][data-ready=true]").waitFor();
      await page.getByRole("button", { name: /^Computer/ }).click();
      const launcher = page.getByRole("button", { name: "Open personal site (Inception)" });
      await launcher.click();
      const frameHost = page.locator("iframe[src^='/inception']");
      const frame = frameHost.contentFrame();
      await frame.locator("#projects").waitFor();
      assert.equal(await frame.locator("body").evaluate((el) => el.scrollWidth <= document.documentElement.clientWidth + 1), true);
      assert.equal(await frame.locator("script[src*='_vercel']").count(), 0);
      await page.getByRole("button", { name: /Man Cave/ }).click();
      await frame.locator("[data-room][data-ready=true]").waitFor();
      await frame.getByRole("button", { name: /^Computer/ }).click();
      const pong = frame.locator("[data-inception-pong]");
      await pong.waitFor();
      assert.equal(await frame.locator("iframe").count(), 0);
      assert.equal(await frame.locator("[data-inception-launch]").count(), 0);
      await pong.getByRole("button", { name: "Play", exact: true }).click();
      const paddle = pong.locator("[data-pong-paddle]");
      if (mobile) {
        const court = await pong.locator("[data-pong-court]").boundingBox();
        assert.ok(court);
        const touch = await touchSession(page);
        await touch.down(1, court.x + 20, court.y + court.height * 0.25);
        await touch.move(1, court.x + 20, court.y + court.height * 0.1);
        await touch.up(1);
      } else {
        await page.keyboard.down("ArrowUp");
        try { await page.waitForTimeout(220); } finally { await page.keyboard.up("ArrowUp"); }
      }
      assert.ok(Number(await paddle.getAttribute("y")) < 75);
      await pong.getByRole("button", { name: /Room/ }).click();
      await pong.waitFor({ state: "detached" });
      await frame.getByRole("button", { name: /^Arcade/ }).click();
      await pong.waitFor();
      assert.equal(await frame.locator("iframe").count(), 0);
      await page.getByRole("region", { name: "Inception browser" }).getByRole("button", { name: /Computer/ }).click();
      await frameHost.waitFor({ state: "detached" });
      await launcher.waitFor();
      await page.waitForFunction(() => document.activeElement?.hasAttribute("data-inception-launch"));
      await page.getByRole("button", { name: /^Arcade/ }).click();
      await page.locator("[data-arcade-view=picker]:visible").waitFor();
    } finally {
      await browser.close();
    }
  });
}
