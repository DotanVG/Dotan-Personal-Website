import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { test } from "node:test";

const harness = new URL("./lib.mjs", import.meta.url).href;
test("a timed-out Node test immediately disconnects its owned browser", () => {
  const exercise = (cleanup) => spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { test } from "node:test";
    import { launch } from ${JSON.stringify(harness)};
    const { browser, page, close } = await launch();
    browser.once("disconnected", () => console.log("browser-disconnected"));
    try {
      await test("deliberate timeout", { timeout: 100 }, async (t) => {
        ${cleanup ? 'const { closeOnAbort } = await import(' + JSON.stringify(harness) + '); closeOnAbort(browser, t.signal);' : ''}
        try { await page.waitForFunction(() => false, { timeout: 0 }); }
        catch { console.log("pending-command-unwound"); }
      });
      for (let i = 0; i < 20 && browser.isConnected(); i++) await new Promise(r => setTimeout(r, 25));
      console.log("connected-after-timeout=" + browser.isConnected());
    } finally {
      await close();
    }
  `], { encoding: "utf8", timeout: 20000 });
  for (const [cleanup, expected] of [[false, true], [true, false]]) {
    const child = exercise(cleanup);
    assert.ifError(child.error);
    assert.equal(child.status, 1, child.stderr + child.stdout);
    assert.match(child.stdout, /testTimeoutFailure|test timed out after 100ms/);
    // Without the abort binding, the pending command keeps the browser connected.
    const connected = child.stdout.indexOf("connected-after-timeout=");
    const disconnected = child.stdout.indexOf("browser-disconnected");
    assert.ok(connected >= 0 && disconnected >= 0, child.stdout);
    assert.match(child.stdout, new RegExp("connected-after-timeout=" + expected));
    assert.match(child.stdout, /pending-command-unwound/);
  }
});

