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
  console.log(JSON.stringify({ stage: label, petDelta: { x: b.x - a.x, y: b.y - a.y, width: b.width - a.width, height: b.height - a.height } }));
  for (const key of ["x", "y", "width", "height"]) assert.ok(Math.abs(a[key] - b[key]) <= 0.5, `${label} ${key}: ${a[key]} -> ${b[key]}`);
}
async function settle(page) { await page.waitForTimeout(220); }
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
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
  await settle(page);
}
function geometry() {
  const b = document.getElementById("mini-dotan-contact").getBoundingClientRect();
  const p = document.querySelector("button[aria-label='Contact Dotan']").getBoundingClientRect();
  const el = document.getElementById("mini-dotan-contact");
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
  test(`${label}: consent never moves the pet; contact opens at the current corner`, { timeout: 420000 }, async () => {
    const { browser, page } = await launch({ ...mode, consent: "prompt" });
    try {
      await ready(page);
      const spots = [null, [48, 120], [mode.width - 48, 120], [48, mode.height - 48], [mode.width - 48, mode.height - 48]];
      for (const [index, spot] of spots.entries()) {
        if (spot) {
          const previous = await rect(page);
          await drop(page, ...spot);
          const dock = page.locator("[data-mini-dotan]");
          assert.equal(await dock.getAttribute("data-side"), spot[0] < mode.width / 2 ? "left" : "right");
          assert.equal(await dock.getAttribute("data-edge"), spot[1] < mode.height / 2 ? "top" : "bottom");
          if (index !== spots.length - 1) assert.notDeepEqual(await rect(page), previous, "pet remains draggable above a modal dim");
        }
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
        if (index === 0) await page.screenshot({ path: path.join(OUT, `after-${label}-consent-drop-${index}.png`), scale: "css" });
        const before = await rect(page);
        await tap(page, mode.mobile);
        assert.equal(await page.locator("[data-dv-consent]").isVisible(), true);
        assert.equal(await page.getByRole("dialog").getByRole("textbox", { name: "Name", exact: true }).count(), 0, "tap never advances consent to the form");
        unmoved(before, await rect(page), "consent tap");
        await page.locator("[data-dvc='reject']").click();
        await settle(page);
        unmoved(before, await rect(page), "consent close");
        await tap(page, mode.mobile);
        await page.getByRole("dialog").getByLabel("Name", { exact: true }).waitFor();
        await settle(page);
        unmoved(before, await rect(page), "form opens without moving the pet");
        const form = await page.evaluate(geometry);
        console.log(JSON.stringify({ label, index, stage: "form", pet: await rect(page), ...form }));
        assert.ok(form.inView, "form clamped");
        assert.deepEqual(form.scroll, [0, 0], "form opening never scrolls the page");
        if (mode.mobile) {
          assert.ok(form.box.height <= mode.height - 24, "phone form is not a full-height sheet");
          assert.ok(form.gap >= 4 && form.gap <= 16, "phone form is attached to the pet");
        } else {
          assert.ok(form.contentHeight <= form.bodyHeight + 1, "desktop has no internal scroll");
          assert.ok(form.gap >= 4 && form.gap <= 16, `desktop form gap ${form.gap}`);
          assert.ok(form.aim <= 15, `desktop tail aim ${form.aim}`);
        }
        const dialog = page.getByRole("dialog");
        // An interaction inside the form is not a second press on Mini Dotan.
        await dialog.getByText(/build something/i).click();
        assert.equal(await dialog.isVisible(), true, "interacting with the form keeps it open");
        unmoved(before, await rect(page), "form interaction");
        await tap(page, mode.mobile);
        await dialog.waitFor({ state: "hidden" });
        await settle(page);
        unmoved(before, await rect(page), "second pet tap closes the form without moving the pet");
        assert.deepEqual(await page.evaluate(() => [scrollX, scrollY]), [0, 0], "pet toggle never scrolls the page");
        await tap(page, mode.mobile);
        await dialog.getByLabel("Name", { exact: true }).waitFor();
        await page.getByRole("button", { name: "Close contact form" }).click();
        await settle(page);
        unmoved(before, await rect(page), "form close");
        assert.deepEqual(await page.evaluate(() => [scrollX, scrollY]), [0, 0], "form closing never scrolls the page");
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
      await page.route(/formspree/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
      const formPet = await rect(page);
      await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("Popup check");
      await page.getByRole("dialog").getByLabel("Email", { exact: true }).fill("popup@example.test");
      await page.getByRole("dialog").getByLabel("Message", { exact: true }).fill("Intercepted browser check only.");
      await page.getByRole("dialog").getByRole("button", { name: "Send message" }).click();
      await page.getByRole("dialog").getByText("Message sent.", { exact: true }).waitFor();
      unmoved(formPet, await rect(page), "mocked submission");
      await dim.click({ position: { x: 2, y: 2 } });
      await dim.waitFor({ state: "detached" });
      assert.equal(await page.locator(PET).evaluate((el) => el === document.activeElement), true);
      const privacy = page.locator("footer [data-dv-consent-open]");
      await privacy.click();
      await page.locator("[data-dv-consent]").waitFor();
      await page.keyboard.press("Escape");
      await dim.waitFor({ state: "detached" });
      assert.equal(await privacy.evaluate((el) => el === document.activeElement), true, "focus returns to Privacy settings opener");
    } finally { await browser.close(); }
  });

  test(`${label}: spontaneous speech is stationary and non-modal; a pet tap swaps it to contact`, { timeout: 120000 }, async (t) => {
    // These positions model independent visits. A fresh renderer and clock
    // avoid carrying a succession of clock-instrumented reloads between them.
    for (const spot of [null, [48, 120], [mode.width - 48, 120], [48, mode.height - 48], [mode.width - 48, mode.height - 48]]) {
      const { close, page } = await launch({ ...mode, signal: t.signal });
      try {
        await page.clock.install();
        await page.goto(BASE, { waitUntil: "domcontentloaded" });
        await page.locator(PET).waitFor();
        await settle(page);
        await page.locator("[data-mini-dotan][data-arriving]").waitFor({ state: "detached" });
        if (spot) await drop(page, ...spot);
        const before = await rect(page);
        const speech = page.getByRole("status").filter({ has: page.getByRole("button", { name: "Dismiss message" }) });
        // Advance only the idle greeting delay; keep all placement/tap assertions real.
        await page.clock.fastForward(5500);
        await speech.waitFor({ timeout: 5000 });
        unmoved(before, await rect(page), "speech open");
        const m = await page.evaluate(geometry);
        assert.ok(m.inView && m.gap >= 4 && m.gap <= 16 && m.aim <= 15, JSON.stringify(m));
        assert.equal(await page.locator("[data-mini-dotan-backdrop]").count(), 0);
        assert.equal(await speech.getAttribute("aria-modal"), null);
        await page.locator("header a").first().focus();
        assert.equal(await page.locator("header a").first().evaluate((el) => document.activeElement === el), true, "speech never traps focus");
        if (!spot) {
          await tap(page, mode.mobile);
          await page.getByRole("dialog").getByLabel("Name", { exact: true }).waitFor();
          assert.equal(await speech.isVisible(), false);
          assert.equal(await page.locator("[data-mini-dotan-backdrop]").count(), 1);
          unmoved(before, await rect(page), "speech to form tap");
          await page.getByRole("button", { name: "Close contact form" }).click();
        } else {
          await speech.getByRole("button", { name: "Dismiss message" }).click();
        }
        await settle(page);
        unmoved(before, await rect(page), "speech close");
      } finally { await close(); }
    }
  });

  test(`${label}: contact bubbles adapt to keyboard and orientation without shifting the pet on open or close`, { timeout: 90000 }, async () => {
    const { browser, page } = await launch({ ...mode, consent: "prompt" });
    try {
      await page.addInitScript(() => {
        const real = window.visualViewport;
        let cut = 0;
        Object.defineProperty(window, "visualViewport", { configurable: true, value: {
          get width() { return real.width; }, get height() { return real.height - cut; },
          get offsetTop() { return real.offsetTop; }, get offsetLeft() { return real.offsetLeft; },
          addEventListener: (...args) => real.addEventListener(...args),
          removeEventListener: (...args) => real.removeEventListener(...args),
        } });
        window.__popupKeyboard = (px) => { cut = px; real.dispatchEvent(new Event("resize")); };
      });
      await page.goto(BASE, { waitUntil: "domcontentloaded" });
      await page.locator(PET).waitFor();
      await settle(page);
      await page.locator("[data-mini-dotan][data-arriving]").waitFor({ state: "detached" });
      await page.locator("[data-dvc='reject']").click();
      const before = await rect(page);
      await tap(page, mode.mobile);
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      if (mode.mobile) {
        await dialog.getByLabel("Name", { exact: true }).focus();
        await page.evaluate(() => window.__popupKeyboard(420));
        await settle(page);
        unmoved(before, await rect(page), "keyboard viewport shrink");
        for (const field of ["Name", "Email", "Message"]) {
          const input = dialog.getByLabel(field, { exact: true });
          await input.focus();
          assert.equal(await input.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return r.top >= visualViewport.offsetTop + 12 && r.bottom <= visualViewport.offsetTop + visualViewport.height - 12;
          }), true, `${field} above keyboard`);
        }
        const send = dialog.getByRole("button", { name: "Send message" });
        await send.scrollIntoViewIfNeeded();
        assert.equal(await send.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.top >= 12 && r.bottom <= visualViewport.height - 12 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }), true, "submit reachable above keyboard");
        await page.evaluate(() => window.__popupKeyboard(0));
        await settle(page);
        unmoved(before, await rect(page), "keyboard restored");
      }
      await page.keyboard.press("Escape");
      await settle(page);
      unmoved(before, await rect(page), "form close after keyboard");
      for (const viewport of [{ width: 844, height: 390 }, { width: 1280, height: 640 }]) {
        await page.setViewportSize(viewport);
        await settle(page);
        const resized = await rect(page);
        await tap(page, mode.mobile);
        await dialog.waitFor();
        unmoved(resized, await rect(page), "open after orientation");
        const fit = await page.evaluate(geometry);
        assert.ok(fit.inView, "short viewport form clamped");
        const sendButton = dialog.getByRole("button", { name: "Send message" });
        await sendButton.scrollIntoViewIfNeeded();
        const send = await sendButton.boundingBox();
        assert.ok(send.y >= 12 && send.y + send.height <= viewport.height - 12, "Send visible after internal scroll");
        assert.equal(await sendButton.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }), true, "Send hittable after internal scroll");
        if (viewport.width === 844) await page.screenshot({ path: path.join(OUT, `after-${label}-844x390-form.png`), scale: "css" });
        await page.keyboard.press("Escape");
        await settle(page);
        unmoved(resized, await rect(page), "close after orientation");
      }
    } finally { await browser.close(); }
  });
}

for (const reducedMotion of ["no-preference", "reduce"]) {
  test(`speech auto-dismisses after 8.5s with ${reducedMotion}`, { timeout: 30000 }, async () => {
    const { browser, page } = await launch({ width: 390, height: 844, mobile: true, reducedMotion });
    try {
      await page.clock.install();
      // Stamp the (fake) clock the moment the speech renders, so the 8.5s
      // window is measured from its real start rather than from test round trips.
      await page.addInitScript(() => {
        const seen = () => {
          if (window.__speechShownAt === undefined && document.querySelector("button[aria-label='Dismiss message']")) window.__speechShownAt = Date.now();
        };
        new MutationObserver(seen).observe(document, { childList: true, subtree: true });
      });
      await page.goto(BASE, { waitUntil: "domcontentloaded" });
      const dismiss = page.getByRole("button", { name: "Dismiss message" });
      await dismiss.waitFor({ timeout: 15000 });
      const before = await rect(page);
      // Pause ahead of the clock so the round trip cannot target the past.
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      const advanceTo = async (offset) => {
        const wait = await page.evaluate((o) => window.__speechShownAt + o - Date.now(), offset);
        assert.ok(wait >= 0, `target ${offset}ms after speech appeared is still ahead of the clock`);
        await page.clock.runFor(wait);
      };
      await advanceTo(8000);
      assert.equal(await dismiss.isVisible(), true, "speech remains for about 8.5 seconds");
      await advanceTo(8800);
      assert.equal(await dismiss.isVisible(), false, "speech expires without animation or interaction");
      unmoved(before, await rect(page), "speech auto-dismiss");
      assert.equal(await page.locator("[data-mini-dotan-backdrop]").count(), 0);
    } finally { await browser.close(); }
  });
}

function ctaOverlap() {
  const b = document.getElementById("mini-dotan-contact").getBoundingClientRect();
  const p = document.querySelector("button[aria-label='Contact Dotan']").getBoundingClientRect();
  const links = [...document.querySelectorAll("[data-hero-ctas] a")];
  const area = (a, c) => Math.max(0, Math.min(a.x + a.width, c.right) - Math.max(a.x, c.x)) * Math.max(0, Math.min(a.y + a.height, c.bottom) - Math.max(a.y, c.y));
  const ctas = links.map((el) => el.getBoundingClientRect());
  // Placement uses layout dimensions; painted height can differ by a fraction of a pixel.
  const { offsetWidth: w, offsetHeight: h } = document.getElementById("mini-dotan-contact");
  const origins = [
    [p.x + p.width / 2 - w / 2, p.y - 10 - h],
    [p.x + p.width / 2 - w / 2, p.bottom + 10],
    [p.x - 10 - w, p.y + p.height / 2 - h / 2],
    [p.right + 10, p.y + p.height / 2 - h / 2],
  ].map(([x, y]) => ({ x: Math.max(12, Math.min(x, innerWidth - 12 - w)), y: Math.max(12, Math.min(y, innerHeight - 12 - h)), width: b.width, height: b.height }));
  const adjacent = origins.filter((a) => area(a, p) === 0);
  const overlaps = ctas.map((c) => area(b, c));
  return { overlaps, total: overlaps.reduce((a, v) => a + v, 0), minimum: Math.min(...adjacent.map((a) => ctas.reduce((sum, c) => sum + area(a, c), 0))), exploreArea: ctas[2].width * ctas[2].height };
}

for (const browserName of ["chromium", "webkit"]) {
  for (const [width, height] of [[390, 844], [320, 568]]) {
    test(`${browserName}-${width}: settled speech avoids hero CTAs; consent actions stay hittable`, { timeout: 30000 }, async (t) => {
      const { browser, page } = await launch({ browserName, width, height, mobile: true });
      try {
        await page.goto(BASE, { waitUntil: "domcontentloaded" });
        await page.getByRole("button", { name: "Dismiss message" }).waitFor({ timeout: 15000 });
        await page.locator("[data-hero-ctas][data-settled]").waitFor();
        await settle(page);
        const speech = await page.evaluate(ctaOverlap);
        t.diagnostic(JSON.stringify({ width, speech }));
        assert.ok(Number.isFinite(speech.minimum), "an adjacent placement exists");
        if (width === 390) assert.equal(speech.total, 0, "speech clears all hero CTAs");
        else {
          assert.ok(speech.total <= speech.minimum + 1, "320px uses the least-overlapping adjacent side");
          assert.ok(speech.overlaps[2] < speech.exploreArea, "Explore link text is never entirely covered");
        }
        await page.screenshot({ path: path.join(OUT, `after-${browserName}-${width}x${height}-speech.png`), scale: "css" });
        const before = await rect(page);
        await tap(page, true);
        await page.getByRole("dialog").getByLabel("Name", { exact: true }).waitFor();
        unmoved(before, await rect(page), "CTA speech to form");
        await page.screenshot({ path: path.join(OUT, `after-${browserName}-${width}-quip-to-form.png`), scale: "css" });
        await page.keyboard.press("Escape");
        await page.evaluate(() => window.dvConsent.open());
        await page.locator("[data-dv-consent]").waitFor();
        await settle(page);
        t.diagnostic(JSON.stringify({ width, consentOverlap: await page.evaluate(ctaOverlap) }));
        assert.equal((await page.evaluate(geometry)).inView, true);
        for (const choice of ["accept", "reject"]) {
          const button = page.locator(`[data-dvc='${choice}']`);
          assert.equal(await button.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return r.width >= 44 && r.height >= 44 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          }), true, "consent choice at least 44px and hittable");
        }
      } finally { await browser.close(); }
    });
  }
}
