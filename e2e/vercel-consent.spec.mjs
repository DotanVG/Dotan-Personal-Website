import assert from "node:assert/strict";
import test from "node:test";
import { chromium, webkit } from "playwright-core";
import { BASE } from "./lib.mjs";

const origin = new URL(BASE).origin;
const scripts = ["/_vercel/insights/script.js", "/_vercel/speed-insights/script.js"];
const probes = ["/_vercel/insights/view", "/_vercel/speed-insights/vitals"];

for (const engine of [chromium, webkit]) {
  test(`${engine.name()} Vercel consent lifecycle`, async (t) => {
    assert.ok(["localhost", "127.0.0.1"].includes(new URL(BASE).hostname));
    const browser = await engine.launch(engine === chromium ? { channel: process.env.E2E_CHANNEL ?? "chrome" } : {});
    t.after(() => browser.close());
    for (const choice of ["reject", "close", "accept"]) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block",
      });
      const loads = [], sends = [];
      await page.context().route("**/*", (route) => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== origin || /^\/(api|_next\/image)/.test(url.pathname) || req.resourceType() === "media") return route.abort();
        if (!url.pathname.startsWith("/_vercel/")) return route.continue();
        if (scripts.includes(url.pathname)) loads.push(url.pathname);
        else sends.push([req.method(), url.pathname]);
        return route.fulfill({ contentType: "application/javascript", body: "" });
      });
      await page.goto(BASE);
      await page.locator("[data-hero-ctas][data-settled]").waitFor();
      await page.locator("[data-dv-consent]").waitFor();
      await page.waitForTimeout(500);
      assert.deepEqual([loads, sends], [[], []]);
      const choose = async (action) => {
        await page.locator(`[data-dvc="${action}"]`).click();
        await page.locator("[data-dv-consent]").waitFor({ state: "detached" });
      };
      await choose(choice);
      if (choice === "accept") {
        await page.waitForFunction(() => window.vaq?.length && window.siq?.length);
        // Exercise the SDK callbacks left in memory, even after the providers unmount.
        const probe = () => page.evaluate((paths) => {
          return [window.vaq, window.siq].map((queue, i) => {
            const filter = queue.findLast(([key]) => key === "beforeSend")[1];
            const event = filter({ url: location.origin + "/?private=1#fragment" });
            return event && navigator.sendBeacon(paths[i], event.url);
          });
        }, probes);
        assert.deepEqual(await probe(), [true, true]);
        await page.evaluate(() => window.dvConsent.open());
        await choose("reject");
        assert.deepEqual(await probe(), [null, null]);
        await page.evaluate(() => window.dvConsent.open());
        await choose("accept");
      }
      await page.waitForTimeout(500);
      console.log(choice, loads, sends);
      assert.deepEqual(loads.sort(), choice === "accept" ? scripts : []);
      assert.deepEqual(sends.sort(), choice === "accept" ? probes.map((path) => ["POST", path]) : []);
      loads.length = sends.length = 0;
      await page.reload();
      await page.locator("[data-hero-ctas][data-settled]").waitFor();
      assert.deepEqual(loads.sort(), choice === "accept" ? scripts : []);
      assert.deepEqual(sends, []);
      await page.close();
    }
  });
}
