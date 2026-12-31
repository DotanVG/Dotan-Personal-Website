import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { BASE } from "./lib.mjs";

for (const mode of ["explore", "clean"]) {
  for (const [width, height] of [[390, 844], [1280, 720]]) {
    for (const choice of ["reject", "close", "accept", "Escape"]) {
      test(`${mode} ${width} fresh consent ${choice}`, async (t) => {
        const origin = new URL(BASE).origin;
        assert.ok(["localhost", "127.0.0.1"].includes(new URL(BASE).hostname));
        const browser = await chromium.launch({
          ...(process.env.E2E_EXECUTABLE ? { executablePath: process.env.E2E_EXECUTABLE } : { channel: process.env.E2E_CHANNEL ?? "chrome" }),
          args: mode === "clean" ? ["--disable-gpu"] : ["--disable-gpu-compositing", "--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
        });
        t.after(() => browser.close());
        const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", serviceWorkers: "block" });
        const expectedConsent = choice === "accept" ? "granted" : "denied";
        const expectedHosts = choice === "accept" ? ["cdn.provesrc.com", "www.googletagmanager.com"] : [];
        const hits = [];
        await context.route("**/*", (route) => {
          const url = new URL(route.request().url());
          if (url.origin === origin && route.request().resourceType() === "image") {
            return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' });
          }
          if (url.origin === origin && !/^\/(?:_vercel|api)\//.test(url.pathname)) return route.continue();
          if (url.origin !== origin) hits.push(url.hostname);
          if (expectedHosts.includes(url.hostname)) {
            return route.fulfill({
              contentType: "application/javascript",
              body: "(window.mockProviders ??= []).push(document.currentScript.src);",
            });
          }
          return route.fulfill({ contentType: "application/javascript", body: "" });
        });
        await context.addInitScript(() => { window.dvConsentConfig = { hosts: [location.hostname] }; });
        const page = await context.newPage();
        page.setDefaultTimeout(120000);
        await page.goto(BASE + "/?mode=" + mode, { waitUntil: "domcontentloaded" });
        const room = page.locator('[data-room][data-ready="true"]');
        if (mode === "explore") await room.waitFor({ timeout: 90000 });
        const prompt = page.locator("[data-dv-consent]");
        await prompt.waitFor({ timeout: 90000 });
        assert.equal(await prompt.count(), 1);
        assert.deepEqual(hits, []);
        for (const action of ["accept", "reject", "close"]) {
          const box = await page.locator(`[data-dvc="${action}"]`).boundingBox();
          assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height);
        }
        if (choice === "Escape") {
          await page.keyboard.press("Tab");
          assert.ok(await page.evaluate(() => !!document.activeElement.closest("[data-dv-consent]")));
          await page.keyboard.press(choice);
        } else await page.locator(`[data-dvc="${choice}"]`).click();
        await prompt.waitFor({ state: "detached" });
        assert.equal(await page.evaluate(() => window.dvConsent.get()), expectedConsent);
        await page.keyboard.press("Tab");
        if (mode === "explore") {
          await page.keyboard.press("ArrowRight");
          await page.locator('[data-room][data-station="arcade"]').waitFor();
        } else {
          const contact = page.locator('#top a[href="#contact"]');
          if (width === 390) await contact.click();
          else {
            await contact.focus();
            await page.keyboard.press("Enter");
          }
          await page.waitForURL(/#contact$/);
        }
        if (choice === "accept") {
          await page.waitForFunction(() => window.mockProviders?.length >= 2);
          await page.waitForLoadState("networkidle");
        }
        assert.deepEqual(hits.sort(), expectedHosts);

        if (mode === "explore" && ["accept", "reject"].includes(choice)) {
          const saved = await page.evaluate(() => localStorage.getItem("dv-consent"));
          assert.ok(saved);
          hits.length = 0;
          await page.reload({ waitUntil: "domcontentloaded" });
          await room.waitFor();
          if (choice === "accept") await page.waitForFunction(() => window.mockProviders?.length >= 2);
          await page.waitForLoadState("networkidle");
          assert.equal(await prompt.count(), 0);
          assert.equal(await page.evaluate(() => localStorage.getItem("dv-consent")), saved);
          assert.equal(await page.evaluate(() => window.dvConsent.get()), expectedConsent);
          assert.deepEqual(hits.sort(), expectedHosts);
        }
      });
    }
  }
}
