import { readFileSync } from "node:fs";
import { BASE, sleep } from "./lib.mjs";

const BRIDGE = readFileSync(new URL("../public/arcade-bridge.js", import.meta.url), "utf8");
const room = (page) => page.locator("[data-room]");
const reset = (page) => page.locator("[data-room-reset]");
const attr = (page, name) => room(page).getAttribute(`data-${name}`);
const at = (page, name) => page.evaluate((n) => window.__roomScreenOf(n), name);

async function waitForLiveFrameInput(target) {
  // Visibility can precede the new cross-origin frame's first stable input surface.
  // Wait for navigation and stable frames, then require exactly one real touch.
  await target.waitFor();
  await target.evaluate(async (element) => {
    const doc = element.ownerDocument;
    if (doc.readyState !== "complete") {
      await new Promise(resolve => doc.defaultView.addEventListener("load", resolve, { once: true }));
    }
    const win = doc.defaultView;
    let same = 0;
    let previous = "";
    while (same < 6) {
      await new Promise(resolve => win.requestAnimationFrame(resolve));
      const r = element.getBoundingClientRect();
      const fingerprint = [r.x, r.y, r.width, r.height, win.innerWidth, win.innerHeight].join();
      same = fingerprint === previous ? same + 1 : 0;
      previous = fingerprint;
    }
  });
}

async function openRoom(page) {
  // Every game origin answers with a stub that carries the real arcade bridge.
  await page.route(/https:\/\/((count-dawn|beat-em-pie|orbital-breach|dotkemon)\.vercel\.app|react-node-url-mdata-fetch-dotanv\.netlify\.app)\//, (route) =>
    route.fulfill({ contentType: "text/html", body: `<!doctype html><title>stub</title><body style="height:100vh;margin:0"><h1>game stub</h1><script>${BRIDGE}</script>` }),
  );
  await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]', { timeout: 60000 });
  await page.waitForFunction(() => typeof window.__roomScreenOf === "function");
}

async function drag(page, [x, y], [dx, dy], { steps = 12, hold = 0 } = {}) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps);
    await sleep(30);
  }
  if (hold) await sleep(hold);
  await page.mouse.up();
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export { waitForLiveFrameInput, room, reset, attr, at, openRoom, drag, dist };
