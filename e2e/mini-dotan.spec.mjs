// Mini Dotan on a phone: speech bubbles, the walk while being dragged and glances
// toward the visitor's finger, across default settings, quiet mode and system
// reduced motion (real CDP touch).
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, sleep, touchSession } from "./lib.mjs";

const frame = (page) =>
  page.evaluate(() => {
    const s = document.querySelector("[data-mini-dotan] [class*=sprite]")?.style;
    return [Number(s?.getPropertyValue("--row") || 0), Number(s?.getPropertyValue("--col") || 0)];
  });

async function observe(opts, init) {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, ...opts, init });
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    await pet.waitFor({ timeout: 30000 });
    await sleep(7000); // idle long enough for the greeting
    const greeted = (await page.locator("[data-mini-dotan]").innerText()).includes("Hi, I’m Mini Dotan");
    await page.locator("[aria-label='Dismiss message']").click({ timeout: 500 }).catch(() => {});
    const b = await pet.boundingBox();
    const touch = await touchSession(page);
    const frames = [];
    await touch.down(1, b.x + b.width / 2, b.y + b.height / 2);
    for (let i = 1; i <= 24; i++) {
      await touch.move(1, b.x + b.width / 2 - i * 10, b.y + b.height / 2 - i * 2);
      await sleep(50);
      frames.push(await frame(page));
    }
    await touch.up(1);
    const walkRows = frames.filter(([row]) => row === 2).length; // row 2 = walking left
    const cols = new Set(frames.filter(([row]) => row === 2).map(([, col]) => col));
    return { greeted, walkRows, animated: cols.size > 1, errors: realErrors(logs) };
  } finally {
    await browser.close();
  }
}

/** Tap, then hold-and-scroll, somewhere above-left of him; record what he does. */
async function glances(opts, init) {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, ...opts, init });
  let watch;
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").waitFor({ timeout: 30000 });
    await sleep(1500);
    // A spot on plain page content, so the tap doesn't follow a link.
    const spot = await page.evaluate(() => {
      for (let y = 180; y < 520; y += 20)
        for (let x = 24; x < 200; x += 16) {
          const el = document.elementFromPoint(x, y);
          if (el && !el.closest("a, button, input, textarea, select, label, [role=button]")) return { x, y };
        }
      return null;
    });
    assert.ok(spot, "found a non-interactive spot to tap");
    const touch = await touchSession(page);
    const states = new Set();
    watch = setInterval(() => {
      page.evaluate(() => document.querySelector("[data-mini-dotan]")?.dataset.state).then((s) => states.add(s), () => {});
    }, 60);

    await touch.down(1, spot.x, spot.y);
    await sleep(120);
    await touch.up(1);
    await sleep(250);
    const tap = await frame(page);
    await sleep(1000);
    const afterTap = await frame(page);

    await sleep(2700); // a fresh scroll session
    await touch.down(1, spot.x, 620);
    await sleep(120);
    const held = await frame(page);
    const poses = new Set();
    for (let i = 1; i <= 12; i++) {
      await touch.move(1, spot.x, 620 - i * 30);
      await sleep(60);
      const [row, col] = await frame(page);
      poses.add(`${row},${col}`);
    }
    await touch.up(1);
    const scrolled = await page.evaluate(() => scrollY);
    await sleep(1800);
    const afterScroll = await frame(page);
    clearInterval(watch);
    return { spot, tap, afterTap, held, poses: [...poses], scrolled, afterScroll, hopped: states.has("hopping"), errors: realErrors(logs) };
  } finally {
    clearInterval(watch);
    await browser.close();
  }
}

test("default: greets after a quiet moment and walks while dragged", { timeout: 60000 }, async () => {
  const r = await observe({});
  assert.equal(r.greeted, true);
  assert.ok(r.walkRows > 15 && r.animated, `walking animation during drag (${JSON.stringify(r)})`);
  assert.deepEqual(r.errors, []);
});

test("quiet mode: no unsolicited bubbles, but still walks when you drag him", { timeout: 60000 }, async () => {
  const r = await observe({}, () => localStorage.setItem("mini-dotan-quiet", "true"));
  assert.equal(r.greeted, false, "quiet mode keeps him silent");
  assert.ok(r.walkRows > 15 && r.animated, `walks during a drag (${JSON.stringify(r)})`);
});

test("reduced motion: still speaks, and the walk follows the finger", { timeout: 60000 }, async () => {
  const r = await observe({ reducedMotion: "reduce" });
  assert.equal(r.greeted, true, "reduced motion doesn't silence him");
  assert.ok(r.walkRows > 15 && r.animated, `walks through the frames (${JSON.stringify(r)})`);
});

test("no-preference: a tap gets a glance, a scroll gets a hop", { timeout: 60000 }, async () => {
  const r = await glances({});
  const detail = JSON.stringify(r);
  assert.ok(r.tap[0] >= 9, `looks toward the tap (${detail})`);
  assert.ok(r.afterTap[0] < 9, `and back to neutral after it (${detail})`);
  assert.ok(r.held[0] < 9, `pressing alone isn't a tap yet: no glance (${detail})`);
  assert.ok(r.scrolled > 100, `the gesture scrolled the page (${detail})`);
  assert.equal(r.hopped, true, `the scroll made him hop (${detail})`);
  assert.ok(r.afterScroll[0] < 9, `settles once the page stops (${detail})`);
  assert.deepEqual(r.errors, []);
});

test("reduce: a tap gets a glance; a scroll, which can't hop, gets one held glance", { timeout: 60000 }, async () => {
  const r = await glances({ reducedMotion: "reduce" });
  const detail = JSON.stringify(r);
  assert.ok(r.tap[0] >= 9, `looks toward the tap (${detail})`);
  assert.ok(r.afterTap[0] < 9, `and back to neutral after it (${detail})`);
  assert.ok(r.held[0] < 9, `pressing alone isn't a tap yet: no glance (${detail})`);
  assert.equal(r.poses.length, 1, `one glance, held while scrolling (${detail})`);
  assert.ok(Number(r.poses[0].split(",")[0]) >= 9, `toward the finger (${detail})`);
  assert.equal(r.hopped, false, `no hop under reduced motion (${detail})`);
  assert.ok(r.afterScroll[0] < 9, `settles once the page stops (${detail})`);
  assert.deepEqual(r.errors, []);
});

test("a swipe that starts on an in-page link still hops; tapping the link doesn't", { timeout: 60000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true });
  let watch;
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const dock = page.locator("[data-mini-dotan]");
    await dock.locator("button[aria-label='Contact Dotan']").waitFor({ timeout: 30000 });
    await sleep(1500);
    const link = page.getByRole("link", { name: /get in touch/i }).first();
    const l = await link.boundingBox();
    const states = [];
    watch = setInterval(() => dock.getAttribute("data-state").then((s) => states.push(s), () => {}), 50);
    const touch = await touchSession(page);
    await touch.down(1, l.x + l.width / 2, l.y + l.height / 2);
    for (let i = 1; i <= 12; i++) {
      await touch.move(1, l.x + l.width / 2, l.y + l.height / 2 - i * 30);
      await sleep(60);
    }
    await touch.up(1);
    await sleep(1200);
    const swiped = states.includes("hopping");
    states.length = 0;
    await sleep(3500); // past the hop cooldown
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await sleep(300);
    await link.tap();
    await sleep(2000);
    clearInterval(watch);
    const scrolledTo = await page.evaluate(() => scrollY);
    assert.equal(swiped, true, "swipe from a link hops");
    assert.ok(scrolledTo > 500, "the tap followed the link");
    assert.equal(states.includes("hopping"), false, "no hop for the link's own scroll");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    clearInterval(watch);
    await browser.close();
  }
});

test("touch drag holds him above the finger; release glides into the corner", { timeout: 60000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true });
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    await pet.waitFor({ timeout: 30000 });
    await sleep(1000);
    const b = await pet.boundingBox();
    const touch = await touchSession(page);
    let x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    await touch.down(1, x, y);
    for (let i = 0; i < 20; i++) {
      x -= 12;
      y -= 10;
      await touch.move(1, x, y);
      await sleep(30);
    }
    await sleep(250); // past the 140 ms lift
    const held = await pet.boundingBox();
    const gear = await page.locator("[data-mini-dotan] button[aria-label='Mini Dotan settings']").evaluate((el) => getComputedStyle(el).visibility);
    await touch.up(1);
    await sleep(500);
    const side = await page.locator("[data-mini-dotan]").getAttribute("data-side");
    const detail = JSON.stringify({ x, y, held, gear, side });
    assert.ok(Math.abs(held.x + held.width / 2 - x) <= 2, `centred on the finger (${detail})`);
    assert.ok(Math.abs(held.y + held.height - (y - 40)) <= 2, `feet 40 px above it (${detail})`);
    assert.equal(gear, "hidden", `settings button out of the way while held (${detail})`);
    assert.equal(side, "left", `docks on the side he was carried to (${detail})`);
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("desktop mouse drag is unchanged: he stays under the cursor", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({});
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    await pet.waitFor({ timeout: 30000 });
    await sleep(1000);
    const b = await pet.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(b.x + b.width / 2 - i * 20, b.y + b.height / 2 - i * 10);
      await sleep(20);
    }
    await sleep(100);
    const held = await pet.boundingBox();
    await page.mouse.up();
    assert.ok(Math.abs(held.x - (b.x - 200)) <= 2 && Math.abs(held.y - (b.y - 100)) <= 2, JSON.stringify({ b, held }));
  } finally {
    await browser.close();
  }
});

for (const browserName of ["chromium", "webkit"]) test(browserName + ": the dock portal hides and summons Mini Dotan", { timeout: 60000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, browserName });
  try {
    if (browserName === "webkit") await page.addInitScript(() => {
      localStorage.setItem("mini-dotan-left", "true");
      localStorage.setItem("mini-dotan-top", "true");
    });
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const dock = page.locator("[data-mini-dotan]");
    const pet = dock.locator("button[aria-label='Contact Dotan']");
    await pet.waitFor({ timeout: 30000 });
    await dock.locator("button[aria-label='Mini Dotan settings']").click();
    await dock.getByRole("button", { name: "Hide Mini Dotan" }).click();
    assert.equal(await dock.getAttribute("data-portal"), "departure");
    await assertDockPortal(pet, "normal");
    const show = dock.locator("button[aria-label='Show Mini Dotan']");
    await show.waitFor({ timeout: 2000 });
    assert.equal(await pet.count(), 0, "he's gone");
    assert.equal(await show.evaluate((el) => el === document.activeElement), true, "focus stays on the round button");
    assert.equal(await show.locator("[class*=face]").evaluate((el) => getComputedStyle(el).display), "block", "shows his face");

    await page.reload({ waitUntil: "domcontentloaded" });
    await show.waitFor({ timeout: 30000 });
    assert.equal(await pet.count(), 0, "hidden survives a reload");

    await show.click();
    await pet.waitFor({ timeout: 2000 });
    assert.equal(await dock.getAttribute("data-arriving"), "true", "arrival animation running");
    assert.equal(await dock.getAttribute("data-side"), browserName === "webkit" ? "left" : "right");
    assert.equal(await dock.getAttribute("data-edge"), browserName === "webkit" ? "top" : "bottom");
    await assertDockPortal(pet, "reverse");
    await page.locator("[data-mini-dotan][data-portal]").waitFor({ state: "detached", timeout: 3000 });
    assert.equal(await dock.getAttribute("data-arriving"), null);
    assert.equal(await dock.locator("button[aria-label='Mini Dotan settings']").count(), 1, "back to the ··· menu");
    assert.equal(await page.evaluate(() => localStorage.getItem("mini-dotan-hidden")), "false");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

async function assertDockPortal(pet, direction) {
  const paint = await pet.evaluate((element) => {
    const well = getComputedStyle(element, "::before");
    const petRect = element.getBoundingClientRect();
    const gearRect = element.nextElementSibling.getBoundingClientRect();
    const rim = element.querySelector("[data-mini-dotan-exit-rim]");
    const sprite = element.querySelector("[class*=sprite]");
    return {
      well: well.animationName, rim: getComputedStyle(rim).display,
      travel: getComputedStyle(sprite).animationName,
      direction: getComputedStyle(sprite).animationDirection,
      dx: petRect.left + parseFloat(well.left) + parseFloat(well.width) / 2 - (gearRect.left + gearRect.width / 2),
      dy: petRect.top + parseFloat(well.top) + parseFloat(well.height) / 2 - (gearRect.top + gearRect.height / 2),
    };
  });
  assert.match(paint.well, /explore-vortex/);
  assert.equal(paint.rim, "block");
  assert.match(paint.travel, /dock-portal-travel/);
  assert.equal(paint.direction, direction);
  assert.ok(Math.abs(paint.dx) < 2 && Math.abs(paint.dy) < 2, JSON.stringify(paint));
}

/** data-state / data-arriving changes on the dock from the very first paint. */
function recordDock() {
  window.__dock = [];
  new MutationObserver(() => {
    const d = document.querySelector("[data-mini-dotan]");
    if (!d) return;
    const now = `${d.dataset.state}${d.dataset.arriving ? "+arriving" : ""}`;
    if (window.__dock.at(-1) !== now) window.__dock.push(now);
    if (d.dataset.portal === "arrival") window.__arrivalPortal = true;
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state", "data-arriving"] });
}

async function entrance(opts, init) {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, ...opts });
  try {
    await page.addInitScript(recordDock);
    if (init) await page.addInitScript(init);
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").waitFor({ timeout: 30000 });
    await sleep(1800);
    return {
      states: await page.evaluate(() => window.__dock),
      portal: await page.evaluate(() => !!window.__arrivalPortal),
      hiddenPref: await page.evaluate(() => localStorage.getItem("mini-dotan-hidden")),
      errors: realErrors(logs),
    };
  } finally {
    await browser.close();
  }
}

test("entrance: after load he emerges from the dock portal", { timeout: 60000 }, async () => {
  const r = await entrance({});
  const s = JSON.stringify(r);
  assert.equal(r.states[0], "hidden", `starts as the face button (${s})`);
  assert.ok(r.states.includes("hopping+arriving"), `then jumps through the portal (${s})`);
  assert.equal(r.portal, true, "first load uses the same portal as reopen");
  assert.equal(r.states.at(-1), "idle", `and settles (${s})`);
  assert.notEqual(r.hiddenPref, "true", "the visitor's hide setting isn't touched");
  assert.deepEqual(r.errors, []);
});

test("entrance: skipped in quiet mode; reduced motion just appears", { timeout: 60000 }, async () => {
  const quiet = await entrance({}, () => localStorage.setItem("mini-dotan-quiet", "true"));
  assert.ok(!quiet.states.includes("hidden") && !quiet.states.some((x) => x.includes("hopping")), JSON.stringify(quiet));
  const calm = await entrance({ reducedMotion: "reduce" });
  assert.ok(!calm.states.some((x) => x.includes("hopping")), `no jump under reduced motion (${JSON.stringify(calm)})`);
  assert.equal(calm.states.at(-1), "idle");
});

test("settings and arrow keys offer all four docks", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, mobile: true });
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const dock = page.locator("[data-mini-dotan]");
    const pet = dock.locator("button[aria-label='Contact Dotan']");
    await pet.waitFor({ timeout: 30000 });
    await dock.locator("button[aria-label='Mini Dotan settings']").click();
    const items = await dock.locator("[class*=settings] button").allInnerTexts();
    assert.deepEqual(items.map((t) => t.replace(/\s+/g, " ").trim()), ["Quiet mode Off", "Dock at top", "Hide Mini Dotan"]);
    await page.keyboard.press("Escape");
    await pet.focus();
    await page.keyboard.press("ArrowLeft");
    assert.equal(await dock.getAttribute("data-side"), "left");
    await page.keyboard.press("ArrowRight");
    assert.equal(await dock.getAttribute("data-side"), "right");
    await page.keyboard.press("ArrowUp");
    assert.equal(await dock.getAttribute("data-edge"), "top");
    await page.keyboard.press("ArrowDown");
    assert.equal(await dock.getAttribute("data-edge"), "bottom");
    assert.equal(await page.locator("footer").getByText("Show Mini Dotan").count(), 0, "footer link removed");
  } finally {
    await browser.close();
  }
});

test("top dock persists as contact opens and types", { timeout: 60000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true });
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const dock = page.locator("[data-mini-dotan]");
    const pet = dock.getByRole("button", { name: "Contact Dotan", exact: true });
    await pet.waitFor({ timeout: 30000 });
    await sleep(1400);
    await pet.focus();
    await page.keyboard.press("ArrowUp");
    await page.reload({ waitUntil: "domcontentloaded" });
    await pet.waitFor({ timeout: 30000 });
    await sleep(1500);
    assert.equal(await dock.getAttribute("data-edge"), "top");
    const sprite = dock.locator("[data-pose]");
    assert.equal(await sprite.getAttribute("data-pose"), "perching");
    const character = await pet.boundingBox();
    await pet.tap();
    const dialog = dock.getByRole("dialog", { name: "Contact Dotan" });
    await dialog.waitFor();
    const bounds = await dialog.boundingBox();
    const rested = await pet.boundingBox();
    assert.deepEqual(rested, character, "contact keeps the pet on his shelf");
    assert.equal(await dock.getAttribute("data-side"), "right");
    assert.equal(await dock.getAttribute("data-edge"), "top");
    assert.ok(bounds.x >= 12 && bounds.y >= 12 && bounds.x + bounds.width <= 378 && bounds.y + bounds.height <= 832 && bounds.width >= 280 && bounds.height <= 700, JSON.stringify({ bounds, character }));
    const name = dialog.locator('input[name="name"]');
    await name.fill("Browser check");
    await page.waitForFunction(() => document.querySelector('[data-mini-dotan] [data-pose="typing"]'));
    assert.equal(await name.evaluate((el) => el === document.activeElement), true);
    await sleep(1400);
    assert.notEqual(await sprite.getAttribute("data-pose"), "typing", "typing animation settles");
    await page.keyboard.press("Escape");
    await dock.getByRole("button", { name: "Mini Dotan settings" }).tap();
    await dock.getByRole("button", { name: "Quiet mode" }).tap();
    await page.keyboard.press("Escape");
    await pet.tap();
    await name.fill("Still quiet");
    assert.notEqual(await sprite.getAttribute("data-pose"), "typing", "quiet mode does not react to typing");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /^explore$/i }).click();
    await page.waitForURL(/mode=explore/);
    assert.equal(await dock.count(), 0, "companion unmounts in Explore");
    await page.getByRole("group", { name: "Site mode" }).getByRole("button", { name: /^clean$/i }).first().click({ timeout: 30000 });
    await pet.waitFor({ timeout: 30000 });
    assert.equal(await dock.getAttribute("data-edge"), "top", "shelf preference survives Explore");
    await pet.tap();
    await name.fill("Back from Explore");
    assert.notEqual(await sprite.getAttribute("data-pose"), "typing", "quiet preference survives Explore");
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

test("reduced motion holds the laptop pose and password entry is ignored", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ reducedMotion: "reduce" });
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const dock = page.locator("[data-mini-dotan]");
    const pet = dock.getByRole("button", { name: "Contact Dotan", exact: true });
    await pet.waitFor({ timeout: 30000 });
    await sleep(1200);
    await pet.click();
    const name = dock.locator('input[name="name"]');
    await name.fill("Calm typing");
    const sprite = dock.locator("[data-pose]");
    await page.waitForFunction(() => document.querySelector('[data-mini-dotan] [data-pose="typing"]'));
    const first = await frame(page);
    await sleep(500);
    assert.deepEqual(await frame(page), first, "laptop does not loop under reduced motion");
    await sleep(900);
    assert.notEqual(await sprite.getAttribute("data-pose"), "typing", "typing expires after inactivity");
    // A temporary password field verifies we never react to secrets in future forms.
    // Keep it outside React: mutating the form's text input type gets restored by
    // React before its input event, so it would test ordinary text entry instead.
    await page.evaluate(() => {
      const input = document.createElement("input");
      input.type = "password";
      input.id = "password-privacy-check";
      input.setAttribute("aria-label", "Password privacy check");
      input.style.cssText = "position:fixed;top:100px;left:100px;z-index:100";
      document.body.append(input);
    });
    const password = page.locator("#password-privacy-check");
    await password.fill("not-observed");
    assert.equal(await password.getAttribute("type"), "password");
    assert.notEqual(await sprite.getAttribute("data-pose"), "typing");
  } finally {
    await browser.close();
  }
});

test("320px contact bubble remains reachable above the keyboard; a real pending request wins over typing", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 320, height: 568, mobile: true, init: () => localStorage.setItem("mini-dotan-top", "true") });
  let respond;
  try {
    // Exercise the real form fetch, holding its response without sending a message.
    await page.route("https://formspree.io/**", async (route) => {
      const status = await new Promise((resolve) => { respond = resolve; });
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ ok: status === 200 }) });
    });
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const dock = page.locator("[data-mini-dotan]");
    const pet = dock.getByRole("button", { name: "Contact Dotan", exact: true });
    await pet.waitFor({ timeout: 30000 });
    await sleep(1400);
    await pet.tap();
    const dialog = dock.getByRole("dialog", { name: "Contact Dotan" });
    // CDP cannot open the system keyboard; emit its visual-viewport resize while
    // retaining the layout viewport, including its browser pan offset.
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, "height", { configurable: true, value: 250 });
      Object.defineProperty(visualViewport, "offsetTop", { configurable: true, value: 40 });
      visualViewport.dispatchEvent(new Event("resize"));
    });
    await sleep(100);
    const bounds = await dialog.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320 && bounds.y >= 40 && bounds.y + bounds.height <= 290, JSON.stringify(bounds));
    const name = dialog.locator('input[name="name"]');
    await name.fill("Viewport check");
    await dialog.locator('input[name="_replyto"]').fill("test@example.com");
    await dialog.locator('textarea[name="message"]').fill("Browser-only mocked submission.");
    assert.equal(await dock.locator("[data-pose]").getAttribute("data-pose"), "typing");
    const send = dialog.getByRole("button", { name: "Send message" });
    await send.scrollIntoViewIfNeeded();
    const hit = await send.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { height: r.height, bottom: r.bottom, hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
    });
    assert.ok(hit.hit && hit.height >= 44 && hit.bottom <= 290, JSON.stringify(hit));
    await send.tap();
    await page.waitForFunction(() => document.querySelector("[data-mini-dotan]")?.dataset.state === "submitting");
    await page.waitForFunction(() => document.querySelector("[data-mini-dotan] [data-pose]")?.style.getPropertyValue("--row") === "7");
    assert.equal(await dock.locator("[data-pose]").getAttribute("data-pose"), "original", "pending request owns the sprite");
    assert.equal(await name.isDisabled(), true);
    while (!respond) await sleep(20);
    respond(503);
    await dialog.getByRole("alert").waitFor();
    assert.equal(await dock.getAttribute("data-state"), "error");
    assert.equal(await name.inputValue(), "Viewport check", "failed request preserves the draft");
    assert.equal(await dock.getAttribute("data-edge"), "top");
    respond = undefined;
    await send.tap();
    while (!respond) await sleep(20);
    respond(200);
    await dialog.getByRole("status").waitFor();
    assert.equal(await dock.getAttribute("data-state"), "success");
    assert.equal(await dock.getAttribute("data-edge"), "top");
  } finally {
    respond?.(503);
    await browser.close();
  }
});

test("dragged vertically, he flies through six thruster frames and docks at the top", { timeout: 60000 }, async () => {
  const { browser, page } = await launch({ width: 390, height: 844, mobile: true });
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
    await pet.waitFor({ timeout: 30000 });
    await sleep(1000);
    const b = await pet.boundingBox();
    const touch = await touchSession(page);
    const x = b.x + b.width / 2;
    let y = b.y + b.height / 2;
    const frames = [];
    await touch.down(1, x, y);
    for (let i = 0; i < 30; i++) {
      y -= 12;
      await touch.move(1, x, y);
      await sleep(70);
      frames.push(await page.locator("[data-mini-dotan] [data-pose]").evaluate((el) => [el.dataset.pose, Number(el.style.getPropertyValue("--col"))]));
    }
    await touch.up(1);
    const cols = new Set(frames.filter(([pose]) => pose === "flying").map(([, col]) => col));
    assert.equal(cols.size, 6, `all six flight frames (${JSON.stringify(frames)})`);
    assert.equal(await page.locator("[data-mini-dotan]").getAttribute("data-edge"), "top");
  } finally {
    await browser.close();
  }
});
