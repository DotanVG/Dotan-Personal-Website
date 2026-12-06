import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, OUT, launch } from "./lib.mjs";
import path from "node:path";

const PET = "[data-mini-dotan] button[aria-label='Contact Dotan']";
const modes = [
  { browserName: "webkit", width: 390, height: 844, mobile: true },
  { browserName: "chromium", width: 390, height: 844, mobile: true },
  { browserName: "chromium", width: 1280, height: 800 },
];
const rect = (page) => page.locator(PET).boundingBox();
function unmoved(a, b, label) {
  for (const key of ["x", "y", "width", "height"]) assert.ok(Math.abs(a[key] - b[key]) <= 0.5, `${label} ${key}: ${a[key]} -> ${b[key]}`);
}
async function settle(page) { await page.waitForTimeout(550); }
async function tap(page, mobile) {
  if (mobile) await page.locator(PET).tap();
  else await page.locator(PET).click();
}
async function ready(page) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.locator("[data-dv-consent]").waitFor();
  await page.locator("[data-hero-ctas][data-settled]").waitFor();
  await settle(page);
}
async function drop(page, x, y) {
  const b = await rect(page);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
  await settle(page);
}
function geometry() {
  const b = document.querySelector('[data-mini-dotan] [role="dialog"]').getBoundingClientRect();
  const p = document.querySelector("[aria-label='Contact Dotan']").getBoundingClientRect();
  const el = document.querySelector('[data-mini-dotan] [role="dialog"]');
  const side = el.dataset.tailSide;
  const tail = document.querySelector('[data-mini-dotan] [class*=tail]').getBoundingClientRect();
  const tip = side === "bottom" ? [tail.x + tail.width / 2, tail.bottom] : side === "top" ? [tail.x + tail.width / 2, tail.top] : side === "left" ? [tail.left, tail.y + tail.height / 2] : [tail.right, tail.y + tail.height / 2];
  let angle = Math.atan2(p.y + p.height / 2 - tip[1], p.x + p.width / 2 - tip[0]) - { top: -Math.PI / 2, bottom: Math.PI / 2, left: Math.PI, right: 0 }[side];
  angle = Math.atan2(Math.sin(angle), Math.cos(angle));
  const vp = visualViewport;
  return { gap: Math.hypot(Math.max(0, b.left - p.right, p.left - b.right), Math.max(0, b.top - p.bottom, p.top - b.bottom)), aim: Math.abs(angle) * 180 / Math.PI,
    inView: b.left >= vp.offsetLeft + 7.5 && b.top >= vp.offsetTop + 7.5 && b.right <= vp.offsetLeft + vp.width - 7.5 && b.bottom <= vp.offsetTop + vp.height - 7.5,
    bodyHeight: el.clientHeight, contentHeight: el.scrollHeight, box: b.toJSON(), scroll: [scrollX, scrollY] };
}

for (const mode of modes) {
  const label = `${mode.browserName}-${mode.width}`;
  test(`${label}: popups never move the pet; F4 taps keep the current popup`, { timeout: 240000 }, async () => {
    const { browser, page } = await launch({ ...mode, consent: "prompt" });
    try {
      await ready(page);
      const spots = [null, [48, 120], [mode.width - 48, 120], [48, mode.height - 48], [mode.width - 48, mode.height - 48]];
      for (const [index, spot] of spots.entries()) {
        if (spot) await drop(page, ...spot);
        const check = async (stage) => {
          const m = await page.evaluate(geometry);
          console.log(JSON.stringify({ label, index, stage, ...m }));
          assert.ok(m.inView, `${stage}: dialog in viewport`);
          assert.ok(m.gap >= 4 && m.gap <= 16, `${stage}: gap ${m.gap}`);
          assert.ok(m.aim <= 15, `${stage}: tail aim ${m.aim}`);
          assert.deepEqual(m.scroll, [0, 0]);
        };
        await check("consent settled");
        await page.waitForTimeout(500);
        await check("consent stable");
        const before = await rect(page);
        await tap(page, mode.mobile);
        assert.equal(await page.locator("[data-dv-consent]").isVisible(), true);
        assert.equal(await page.getByRole("dialog").getByLabel("Name", { exact: true }).count(), 0, "tap never advances consent to the form");
        unmoved(before, await rect(page), "consent tap");
        await page.locator("[data-dvc='reject']").click();
        await settle(page);
        unmoved(before, await rect(page), "consent close");
        await tap(page, mode.mobile);
        await page.getByRole("dialog").getByLabel("Name", { exact: true }).waitFor();
        await settle(page);
        unmoved(before, await rect(page), "form open");
        const form = await page.evaluate(geometry);
        assert.ok(form.inView, "form clamped");
        if (mode.mobile) {
          assert.ok(form.box.width >= mode.width - 32 && form.box.height >= mode.height * 0.85, "phone form is a large sheet");
        } else {
          assert.ok(form.contentHeight <= form.bodyHeight + 1, "desktop has no internal scroll");
          assert.ok(form.gap >= 4 && form.gap <= 16, `desktop form gap ${form.gap}`);
          assert.ok(form.aim <= 15, `desktop tail aim ${form.aim}`);
        }
        await tap(page, mode.mobile);
        assert.equal(await page.getByRole("dialog").isVisible(), true, "form tap stays open");
        unmoved(before, await rect(page), "form tap");
        await page.getByRole("button", { name: "Close contact form" }).click();
        await settle(page);
        unmoved(before, await rect(page), "form close");
        await page.evaluate(() => window.dvConsent.open());
        await page.locator("[data-dv-consent]").waitFor();
        await settle(page);
        unmoved(before, await rect(page), "consent reopen");
      }
    } finally { await browser.close(); }
  });

  test(`${label}: modal dim, explicit consent, focus trap and restore`, { timeout: 60000 }, async () => {
    const { browser, page } = await launch({ ...mode, consent: "prompt" });
    let ga = 0;
    page.on("request", (r) => { if (/google-analytics|googletagmanager/.test(r.url())) ga++; });
    try {
      await ready(page);
      await page.screenshot({ path: path.join(OUT, `${process.env.POPUP_EVIDENCE ?? "check"}-${label}-consent.png`), scale: "css" });
      const dim = page.locator("[data-mini-dotan-backdrop]");
      assert.equal(await dim.count(), 1, "consent has dim");
      assert.equal(await page.getByRole("dialog").getAttribute("aria-modal"), "true");
      await dim.click({ position: { x: 2, y: 2 } });
      assert.equal(await page.evaluate(() => window.dvConsent.get()), null);
      assert.equal(await page.locator("[data-dv-consent]").isVisible(), true);
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), true, "Tab trapped");
      }
      await page.keyboard.press("Shift+Tab");
      assert.equal(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), true);
      assert.equal(ga, 0);
      await page.keyboard.press("Escape");
      await dim.waitFor({ state: "detached" });
      assert.equal(await page.locator(PET).evaluate((el) => el === document.activeElement), true);
      await tap(page, mode.mobile);
      await page.getByRole("dialog").getByLabel("Name", { exact: true }).waitFor();
      await page.screenshot({ path: path.join(OUT, `${process.env.POPUP_EVIDENCE ?? "check"}-${label}-form.png`), scale: "css" });
      assert.equal(await page.getByRole("dialog").getAttribute("aria-modal"), "true");
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), true);
      }
      await dim.click({ position: { x: 2, y: 2 } });
      await dim.waitFor({ state: "detached" });
      assert.equal(await page.locator(PET).evaluate((el) => el === document.activeElement), true);
    } finally { await browser.close(); }
  });
}
