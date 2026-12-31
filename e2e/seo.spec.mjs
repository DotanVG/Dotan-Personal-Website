import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { BASE, OUT, report } from "./lib.mjs";
import path from "node:path";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function utcDay(now, offsetDays) {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

// lastContentChange is frozen at `next build` (meta name="date", else sitemap lastmod).
// A build before 00:00 UTC and a test after it are a calendar day apart.
function assertLastmod(actual, buildStamp, now = new Date()) {
  assert.match(actual, ISO_DAY);
  if (typeof buildStamp === "string" && ISO_DAY.test(buildStamp)) {
    assert.equal(actual, buildStamp);
    return;
  }
  const accepted = [utcDay(now, -1), utcDay(now, 0)];
  assert.ok(accepted.includes(actual), `dateModified ${actual} is not ${accepted.join(" or ")}`);
}

async function buildStampedDate(page) {
  const meta = await page.evaluate(() => document.querySelector('meta[name="date"]')?.getAttribute("content") ?? "");
  if (ISO_DAY.test(meta)) return meta;
  const response = await page.request.get(new URL("/sitemap.xml", BASE).href).catch(() => null);
  if (!response?.ok()) return null;
  return (await response.text()).match(/<lastmod>(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
}

test("dateModified matches the build stamp, or today/yesterday UTC", () => {
  const afterMidnight = new Date("2026-12-16T00:30:00.000Z");
  assertLastmod("2026-12-15", "2026-12-15", afterMidnight);
  assert.throws(() => assertLastmod("2026-12-16", "2026-12-15", afterMidnight));
  assertLastmod("2026-12-15", null, afterMidnight);
  assertLastmod("2026-12-16", undefined, afterMidnight);
  assert.throws(() => assertLastmod("2026-12-14", "", afterMidnight));
  assert.throws(() => assertLastmod("2026-12-15T00:00:00.000Z", "2026-12-15", afterMidnight));
  assertLastmod("2026-12-15", "not-a-date", afterMidnight);
  assertLastmod("2025-12-31", null, new Date("2026-01-01T00:05:00.000Z"));
});

for (const width of [390, 1440]) {
  for (const javaScriptEnabled of [false, true]) {
    for (const reducedMotion of ["no-preference", "reduce"]) {
      test(`portfolio visibility: ${width}px, JS ${javaScriptEnabled}, ${reducedMotion}`, async () => {
        const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
        try {
          const context = await browser.newContext({
            viewport: { width, height: 900 }, javaScriptEnabled, reducedMotion,
          });
          await context.route(/googletagmanager|google-analytics|provesrc|formspree/, (route) => route.abort());
          await context.route(/\/_vercel\//, (route) => route.fulfill({ status: 204 }));
          const page = await context.newPage();
          await page.goto(BASE, { waitUntil: "load" });
          if (javaScriptEnabled) {
            await page.locator("[data-mini-dotan]").waitFor();
            const opacity = await page.locator("#contact [data-scroll-reveal]").first().evaluate((el) => getComputedStyle(el).opacity);
            assert.equal(opacity, reducedMotion === "reduce" ? "1" : "0", "offscreen reveal respects motion preference");
          }
          const results = [];
          const selectors = ["#about h2", "#about p.mt-8", "#experience h2", "#experience h3", "#experience li li", "#education h2", "#education h3", "#education li li", "#contact h2", "#contact form", '#contact a[href^="mailto:"]'];
          for (const selector of selectors) {
            const element = page.locator(selector).first();
            await element.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
            await page.waitForFunction((selector) => {
              for (let el = document.querySelector(selector); el; el = el.parentElement) {
                const style = getComputedStyle(el);
                if (Number(style.opacity) < 1 || style.visibility === "hidden" || style.display === "none") return false;
              }
              return true;
            }, selector);
            assert.ok(await element.isVisible(), selector);
            results.push(selector);
          }
          if (!javaScriptEnabled || reducedMotion === "reduce") {
            const hiddenText = await page.locator("#about p.mt-8, #experience h3, #experience p, #experience li li, #education h3, #education p, #education li li").evaluateAll((elements) => elements.filter((element) => {
              for (let el = element; el; el = el.parentElement) {
                const style = getComputedStyle(el);
                if (Number(style.opacity) < 1 || style.transform !== "none") return true;
              }
              return false;
            }).length);
            assert.equal(hiddenText, 0, "all biography and timeline text has a visible, motion-free baseline");
          }
          assert.equal(await page.locator("#contact form input[type='email']").isEnabled(), true);
          const name = `seo-${width}-js-${javaScriptEnabled}-${reducedMotion}`;
          await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
          assert.equal(await page.locator('head link[rel="canonical"]').getAttribute("href"), "https://dotanv.vercel.app");
          const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
          assert.equal(schema["@graph"][0]["@id"], "https://dotanv.vercel.app/#person");
          assert.equal(schema["@graph"][1]["@type"], "ProfilePage");
          assertLastmod(schema["@graph"][1].dateModified, await buildStampedDate(page));
          report(name, { width, javaScriptEnabled, reducedMotion, visible: results });
        } finally {
          await browser.close();
        }
      });
    }
  }
}

test("missing pages return 404 and noindex without a canonical", async () => {
  const response = await fetch(new URL("/dot299-missing-leaf", BASE), { redirect: "manual" });
  assert.equal(response.status, 404);
  const [head] = (await response.text()).split("</head>");
  assert.match(head, /<meta name="robots" content="[^"]*noindex/i);
  assert.doesNotMatch(head, /<link[^>]*rel="canonical"/i);
});

test("Man Cave guide is discoverable and readable with scripts disabled", async () => {
  const url = new URL("/man-cave", BASE);
  const guide = "https://dotanv.vercel.app/man-cave";
  const html = await fetch(url);
  assert.equal(html.status, 200);
  assert.match(html.headers.get("content-type") ?? "", /^text\/html/);
  const body = await html.text();
  assert.match(body, /<h1[^>]*>Man Cave guide<\/h1>/);
  assert.match(body, /<dt[^>]*>Arcade<\/dt>/);
  for (const path of ["/llms.txt", "/llms-full.txt", "/sitemap.xml"]) {
    const index = await fetch(new URL(path, BASE));
    assert.ok(index.ok, path);
    assert.ok((await index.text()).includes(guide), path);
  }

  const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
  try {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    await context.route("**/*", (route) => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(url.href);
    const main = page.getByRole("main");
    assert.ok(await main.getByRole("heading", { name: "Man Cave guide", level: 1 }).isVisible());
    for (const word of ["Arcade", "Computer", "Whiteboard", "Keyboard", "Touch", "Spoiler-light hints"]) {
      assert.ok(await main.getByText(word, { exact: true }).isVisible(), word);
    }
    assert.equal(await main.getByRole("link", { name: "Open Explore mode" }).getAttribute("href"), "/?mode=explore");
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), guide);
    assert.equal(await main.locator("canvas,iframe").count(), 0);
  } finally {
    await browser.close();
  }
});
