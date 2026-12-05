// While the consent prompt is open on a short screen, the pet is hidden so it
// cannot cover a hero CTA. Taller phones keep the lift.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BASE, launch, realErrors } from "./lib.mjs";

const VIEWPORTS = [
  [320, 568], [360, 640], [375, 667], [390, 844], [412, 915], [430, 932],
  [667, 375], [844, 390], [1440, 900], [1280, 720],
];

function artDir() {
  const preferred = "/opt/cursor/artifacts/dot-172";
  try {
    mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch {
    const fallback = path.resolve("e2e/artifacts/dot-172");
    mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}
const ART = artDir();

function overlapArea(a, b) {
  if (!a || !b || a.opacity === 0 || b.opacity === 0) return 0;
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return width * height;
}

async function measure(page) {
  return page.evaluate(() => {
    const box = (el) => {
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return {
        x: rect.x, y: rect.y, width: rect.width, height: rect.height,
        opacity: parseFloat(getComputedStyle(el).opacity),
      };
    };
    const pet = document.querySelector("[data-mini-dotan]");
    const button = pet?.querySelector("button");
    return {
      pet: box(pet),
      skin: box(document.querySelector("[data-dv-consent-skin]")),
      brand: box(document.querySelector("header a")),
      ctas: [...document.querySelectorAll("#top a")].map(box),
      petPointer: button ? getComputedStyle(button).pointerEvents : null,
      transition: pet ? getComputedStyle(pet).transitionDuration : null,
    };
  });
}

test("hidden pet does not cover CTAs, the brand, or the banner", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 1440, height: 900 });
  const rows = [];
  try {
    for (const [width, height] of VIEWPORTS) {
      await page.setViewportSize({ width, height });
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      await page.locator("[data-dv-consent-skin]").waitFor();
      await page.locator("[data-mini-dotan]").waitFor();
      await page.waitForTimeout(250);
      const data = await measure(page);
      const cta = data.ctas.reduce((sum, box) => sum + overlapArea(data.pet, box), 0);
      const brand = overlapArea(data.pet, data.brand);
      const banner = overlapArea(data.pet, data.skin);
      rows.push({ viewport: `${width}x${height}`, cta, brand, banner, opacity: data.pet.opacity, pointer: data.petPointer });
      assert.equal(cta, 0, `${width}x${height} pet covers ${cta}px of hero CTAs`);
      assert.equal(brand, 0, `${width}x${height} pet covers ${brand}px of the header brand`);
      assert.equal(banner, 0, `${width}x${height} pet covers ${banner}px of the banner`);
      if (height <= 700) {
        assert.equal(data.pet.opacity, 0, `${width}x${height} pet stays hidden`);
        assert.equal(data.petPointer, "none");
      } else {
        assert.ok(data.pet.opacity > 0.95, `${width}x${height} pet stays visible`);
      }
    }
    writeFileSync(path.join(ART, "pet-overlap.json"), JSON.stringify(rows, null, 2));
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("[data-mini-dotan]")).transitionDuration), "0.2s");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("the pet fades back in after Accept and after No thanks", { timeout: 60000 }, async () => {
  for (const choice of ["accept", "reject"]) {
    const { browser, page, logs } = await launch({ width: 375, height: 667 });
    try {
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      await page.locator("[data-dv-consent-skin]").waitFor();
      await page.locator("[data-mini-dotan]").waitFor();
      assert.equal(await page.locator("[data-mini-dotan]").evaluate((el) => getComputedStyle(el).opacity), "0");
      await page.locator(`[data-dvc="${choice}"]`).click();
      await page.locator("[data-dv-consent-skin]").waitFor({ state: "detached" });
      await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-mini-dotan]")).opacity === "1");
      const opacity = await page.locator("[data-mini-dotan]").evaluate((el) => getComputedStyle(el).opacity);
      assert.equal(opacity, "1", `${choice} shows the pet again`);
      assert.deepEqual(realErrors(logs), []);
    } finally {
      await browser.close();
    }
  }
});

test("reduced motion shows the pet again without a fade", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 375, height: 667, reducedMotion: "reduce" });
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await page.locator("[data-mini-dotan]").waitFor();
    const duration = await page.locator("[data-mini-dotan]").evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
    assert.ok(duration < 0.05, `reduced motion duration was ${duration}s`);
    await page.locator('[data-dvc="reject"]').click();
    await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-mini-dotan]")).opacity === "1");
  } finally {
    await browser.close();
  }
});
