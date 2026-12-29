// Browser harness: drives the real production build through real keyboard, mouse and (CDP) touch input.
import { chromium, webkit } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3300";
export const OUT = process.env.E2E_OUT ?? path.resolve("e2e/artifacts");
mkdirSync(OUT, { recursive: true });

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function closeOnAbort(browser, signal) {
  let closing;
  const close = () => {
    signal?.removeEventListener("abort", abort);
    return closing ??= browser.close();
  };
  const abort = () => { void close().catch(() => {}); };
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  return close;
}

/** Launch installed Chrome with GPU enabled (headless). */
export async function launch({ signal, linuxAngle = "swiftshader", width = 1440, height = 900, mobile = false, touch = mobile, reducedMotion = "no-preference", init, consent = "denied", browserName = "chromium" } = {}) {
  const browser = await (browserName === "webkit" ? webkit : chromium).launch(browserName === "webkit" ? { headless: true } : {
    channel: process.env.E2E_CHANNEL ?? "chrome",
    headless: process.env.E2E_HEADED ? false : true,
    // SwiftShader keeps WebGL available on GPU-less CI runners.
    // E2E_GL=swiftshader reproduces a GPU-less CI runner on a machine with a GPU.
    args: ["--enable-gpu", "--ignore-gpu-blocklist", `--use-angle=${process.env.E2E_GL ?? (process.platform === "linux" ? linuxAngle : "d3d11")}`, "--enable-unsafe-swiftshader"],
  });
  const close = closeOnAbort(browser, signal);
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 3 : 1,
    hasTouch: touch,
    isMobile: mobile,
    reducedMotion,
  });
  if (init) await context.addInitScript(init);
  // Specs that are not about the prompt expect the pet after a choice.
  if (consent === "denied") {
    await context.addInitScript(() => {
      try {
        if (!localStorage.getItem("dv-consent")) {
          localStorage.setItem("dv-consent", JSON.stringify({ v: 2, analytics: "denied", at: "2026-12-05T00:00:00.000Z" }));
        }
      } catch { /* private mode */ }
    });
  }
  const page = await context.newPage();
  // Never talk to third parties from tests (analytics, social proof, the contact form).
  await page.route(/googletagmanager|google-analytics|provesrc|formspree/, (r) => r.abort());
  // Vercel analytics scripts 404 against a local server and would fail the console-error check.
  await page.route(/\/_vercel\//, (r) => r.fulfill({ status: 204 }));
  const logs = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") logs.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
  return { browser, context, page, logs, close };
}

/** Errors other than the blocked third-party requests above. */
export const realErrors = (logs) =>
  logs.filter((l) =>
    !/Failed to load resource: net::ERR_FAILED|preloaded using link preload/.test(l) &&
    // Linux Chromium lacks Bluetooth support; the deny policy still stays in place.
    l !== "warning: Error with Permissions-Policy header: Unrecognized feature: 'bluetooth'." &&
    // Headless software GL reports driver performance hints (e.g. ReadPixels stalls); not app errors.
    !/^warning: \[\.WebGL-[^\]]+\]GL Driver Message \(OpenGL, Performance,/.test(l)
  );

export async function shot(page, name) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file });
  return file;
}

export function report(name, data) {
  writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(data, null, 2));
}

/** Raw multi-touch through the browser's input pipeline (CDP), so Pointer Events fire as on a phone. */
export async function touchSession(page) {
  const cdp = await page.context().newCDPSession(page);
  const active = new Map();
  const send = (type) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: [...active.entries()].map(([id, p]) => ({ id, x: p.x, y: p.y, radiusX: 8, radiusY: 8, force: 1 })),
    });
  return {
    async down(id, x, y) {
      active.set(id, { x, y });
      await send(active.size === 1 ? "touchStart" : "touchStart");
    },
    async move(id, x, y) {
      active.set(id, { x, y });
      await send("touchMove");
    },
    async up(id) {
      // Chromium treats the points listed in touchEnd as the ones lifted
      // (like DOM changedTouches); the other fingers stay down.
      const p = active.get(id);
      active.delete(id);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: p ? [{ id, x: p.x, y: p.y }] : [] });
    },
    async cancel() {
      active.clear();
      await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    },
  };
}
