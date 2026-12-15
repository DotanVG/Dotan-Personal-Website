// Mini Dotan stays in the visual viewport when the page is pinch-zoomed, and
// does not move at all when visualViewport.scale is 1.
// Page scale emulation is CDP (Chromium). WebKit and Firefox have no equivalent,
// so they lock the scale-1 position — the same one staging paints.
import { test } from "node:test";
import assert from "node:assert/strict";
import { devices } from "playwright-core";
import { BASE, launch } from "./lib.mjs";

const phones = ["iPhone 14", "iPhone 15", "Pixel 7"];

function insets(layoutWidth) {
  return layoutWidth >= 768 ? { right: 24, bottom: 20 } : { right: 12, bottom: 12 };
}

function identity(transform) {
  if (transform === "none") return true;
  const match = String(transform).match(/matrix\(([^)]+)\)/);
  if (!match) return false;
  const [a, b, c, d, e, f] = match[1].split(",").map(Number);
  return Math.abs(a - 1) < 1e-4 && Math.abs(d - 1) < 1e-4 && [b, c, e, f].every((n) => Math.abs(n) < 1e-4);
}

async function measure(page) {
  return page.evaluate(() => {
    const el = document.querySelector("[data-mini-dotan]");
    const r = el.getBoundingClientRect();
    const vv = window.visualViewport;
    return {
      top: r.top,
      left: r.left,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
      anchored: el.hasAttribute("data-vv-anchor"),
      transform: getComputedStyle(el).transform,
      scale: vv?.scale ?? 1,
      vvW: vv?.width ?? innerWidth,
      vvH: vv?.height ?? innerHeight,
      iw: innerWidth,
      ih: innerHeight,
      // Fixed `right` resolves against the root's border box (scrollbar-gutter included).
      layoutW: document.documentElement.offsetWidth,
      rightCss: getComputedStyle(el).right,
      bottomCss: getComputedStyle(el).bottom,
    };
  });
}

function assertResting(box, label) {
  const inset = insets(box.iw);
  const detail = `${label} ${JSON.stringify(box)}`;
  assert.equal(box.scale, 1, detail);
  assert.equal(box.anchored, false, detail);
  assert.ok(identity(box.transform), `scale 1 transform changed (${detail})`);
  assert.equal(box.rightCss, `${inset.right}px`, detail);
  assert.equal(box.bottomCss, `${inset.bottom}px`, detail);
  assert.ok(Math.abs(box.right - (box.layoutW - inset.right)) <= 1, `right edge (${detail})`);
  assert.ok(Math.abs(box.bottom - (box.ih - inset.bottom)) <= 1, `bottom edge (${detail})`);
}

function assertInsideVisual(box, before, label) {
  const inset = insets(before.iw);
  const detail = `${label} ${JSON.stringify(box)}`;
  assert.ok(box.scale > 1, detail);
  assert.equal(box.anchored, true, detail);
  assert.ok(box.left >= -1 && box.top >= -1, `outside the top-left (${detail})`);
  assert.ok(box.right <= box.vvW + 1, `right past the visual viewport (${detail})`);
  assert.ok(box.bottom <= box.vvH + 1, `bottom past the visual viewport (${detail})`);
  assert.ok(Math.abs(box.vvW - box.right - inset.right) <= 2, `not on the visual right edge (${detail})`);
  assert.ok(Math.abs(box.vvH - box.bottom - inset.bottom) <= 2, `not on the visual bottom edge (${detail})`);
  assert.ok(Math.abs(box.width * box.scale - before.width) <= 2, `visual width (${detail})`);
  assert.ok(Math.abs(box.height * box.scale - before.height) <= 2, `visual height (${detail})`);
}

async function openPet(opts) {
  const session = await launch({ mobile: true, ...opts });
  await session.page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await session.page.locator("[data-mini-dotan]").waitFor({ timeout: 30000 });
  await session.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return session;
}

/** Chromium pinch-zoom. Returns false when this engine has no page-scale API. */
async function setPageScale(page, factor) {
  let cdp;
  try {
    cdp = await page.context().newCDPSession(page);
  } catch {
    return false;
  }
  await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: factor });
  await page.waitForFunction((expected) => {
    const el = document.querySelector("[data-mini-dotan]");
    const vv = window.visualViewport;
    if (!el || !vv || Math.abs(vv.scale - expected) > 0.01) return false;
    const anchored = el.hasAttribute("data-vv-anchor");
    if (expected <= 1) return !anchored;
    const box = el.getBoundingClientRect();
    return anchored && box.right <= vv.width + 1 && box.bottom <= vv.height + 1;
  }, factor);
  return true;
}

test("chromium phones: pinch zoom keeps him inside the visual viewport", { timeout: 120000 }, async () => {
  for (const name of phones) {
    const device = devices[name];
    const { browser, page } = await openPet({
      browserName: "chromium",
      width: device.viewport.width,
      height: device.viewport.height,
    });
    try {
      const before = await measure(page);
      assertResting(before, `chromium ${name} scale 1`);
      assert.equal(await setPageScale(page, 2), true, "Chromium CDP page scale");
      const zoomed = await measure(page);
      assertInsideVisual(zoomed, before, `chromium ${name} zoomed`);
      await page.evaluate(() => window.scrollTo(0, 280));
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      assertInsideVisual(await measure(page), before, `chromium ${name} zoomed after scroll`);
      assert.equal(await setPageScale(page, 1), true);
      const restored = await measure(page);
      assertResting(restored, `chromium ${name} restored`);
      assert.ok(Math.abs(restored.right - before.right) <= 0.5 && Math.abs(restored.bottom - before.bottom) <= 0.5, `${name} scale 1 moved`);
    } finally {
      await browser.close();
    }
  }
});

test("chromium desktop and reduced motion: scale 1 is unchanged, zoom still anchors", { timeout: 90000 }, async () => {
  const desktop = await openPet({ browserName: "chromium", width: 1280, height: 800, mobile: false });
  try {
    const before = await measure(desktop.page);
    assertResting(before, "desktop scale 1");
    await setPageScale(desktop.page, 2);
    assertInsideVisual(await measure(desktop.page), before, "desktop zoomed");
    await setPageScale(desktop.page, 1);
    const restored = await measure(desktop.page);
    assertResting(restored, "desktop restored");
    assert.ok(Math.abs(restored.bottom - before.bottom) <= 0.5 && Math.abs(restored.right - before.right) <= 0.5);
  } finally {
    await desktop.browser.close();
  }

  const device = devices["iPhone 14"];
  const reduced = await openPet({
    browserName: "chromium",
    width: device.viewport.width,
    height: device.viewport.height,
    reducedMotion: "reduce",
  });
  try {
    const before = await measure(reduced.page);
    assertResting(before, "reduced motion scale 1");
    await setPageScale(reduced.page, 2);
    assertInsideVisual(await measure(reduced.page), before, "reduced motion zoomed");
  } finally {
    await reduced.browser.close();
  }
});

test("webkit and firefox: scale 1 matches the layout corner (no page-scale API)", { timeout: 120000 }, async () => {
  const cases = [
    ["webkit", "iPhone 14"],
    ["webkit", "iPhone 15"],
    ["firefox", "iPhone 14"],
    ["firefox", "Pixel 7"],
  ];
  for (const [browserName, name] of cases) {
    const device = devices[name];
    const { browser, page } = await openPet({
      browserName,
      width: device.viewport.width,
      height: device.viewport.height,
    });
    try {
      const before = await measure(page);
      assertResting(before, `${browserName} ${name}`);
      // CDP page scale exists on Chromium only. When another engine can zoom, hold him to the same rule.
      if (await setPageScale(page, 2)) {
        assertInsideVisual(await measure(page), before, `${browserName} ${name} zoomed`);
        assert.equal(await setPageScale(page, 1), true);
      }
      const after = await measure(page);
      assertResting(after, `${browserName} ${name} scale 1`);
      assert.ok(Math.abs(after.right - before.right) <= 0.5 && Math.abs(after.bottom - before.bottom) <= 0.5);
    } finally {
      await browser.close();
    }
  }
});

test("explore mode does not mount mini-dotan", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ browserName: "chromium", width: 390, height: 844, mobile: true });
  try {
    await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-room-loading], canvas", { timeout: 30000 });
    assert.equal(await page.locator("[data-mini-dotan]").count(), 0);
  } finally {
    await browser.close();
  }
});
