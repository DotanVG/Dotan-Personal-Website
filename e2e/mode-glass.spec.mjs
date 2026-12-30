import { observeNavigation } from "./navigation-diagnostic.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, launch, realErrors, touchSession } from "./lib.mjs";

test("Clean Liquid Glass switch fits a narrow phone and changes views by touch and keyboard", async () => {
  const { browser, page, logs } = await launch({ width: 320, height: 720, mobile: true, reducedMotion: "reduce" });
  try {
    await page.goto(BASE, { waitUntil: "networkidle" });
    const group = page.getByRole("group", { name: "Site mode" });
    const clean = group.getByRole("button", { name: "Clean" });
    const explore = group.getByRole("button", { name: "Explore" });
    const theme = page.getByRole("button", { name: /dark mode/i }).first();
    await group.waitFor();
    const b = await group.boundingBox();
    const mb = await page.getByRole("button", { name: "Toggle menu" }).boundingBox();
    assert.ok(b.x >= 0 && b.x + b.width <= mb.x && mb.x + mb.width <= 321);
    assert.ok(b.height >= 44);
    assert.equal(await clean.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".room-lens").evaluate((el) => getComputedStyle(el).transitionDuration), "0s");
    if (await theme.count()) assert.ok((await theme.boundingBox()).x >= b.x + b.width - 1);

    const input = await touchSession(page);
    await input.down(1, b.x + b.width / 4, b.y + b.height / 2);
    await input.move(1, b.x + b.width / 4, 240);
    await page.locator('[data-mode-glass][data-sliding]').waitFor();
    assert.equal(await group.locator(".room-lens [data-glass-host], .room-lens canvas").count(), 0,
      "the moving glass must not re-render refracted copies of the labels");
    await input.move(1, b.x + b.width * 0.78, 355); // Just above the middle of a 720px screen.
    assert.equal(await group.evaluate((el) => el.hasAttribute("data-sliding")), true);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await input.up(1);
    await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
    await page.locator('[data-room][data-ready="true"]').waitFor({ timeout: 45000 });
    const roomRail = await group.boundingBox();
    assert.ok(roomRail);
    for (const key of ["x", "y", "width", "height"]) {
      assert.ok(Math.abs(roomRail[key] - b[key]) <= 1, key + " changes between headers");
    }
    assert.equal(await explore.getAttribute("aria-pressed"), "true");
    const roomInput = await touchSession(page);
    await roomInput.down(1, roomRail.x + roomRail.width * 0.75, roomRail.y + roomRail.height / 2);
    await roomInput.move(1, roomRail.x + roomRail.width * 0.25, 290);
    await page.locator("[data-mode-glass][data-sliding]").waitFor();
    await roomInput.up(1);
    await page.waitForURL((url) => !url.searchParams.has("mode"));
    await clean.waitFor();
    const backRail = await group.boundingBox();
    await input.down(2, backRail.x + backRail.width / 4, backRail.y + backRail.height / 2);
    await input.move(2, backRail.x + backRail.width * 0.78, 410);
    await group.locator(".room-lens").waitFor();
    await input.up(2);
    assert.equal(await clean.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("html[data-dv-entering-explore]").count(), 0);
    assert.equal(new URL(page.url()).searchParams.has("mode"), false);
    await explore.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
    assert.deepEqual(realErrors(logs).filter((m) => m.startsWith("pageerror:")), []);
  } finally { await browser.close(); }
});

for (const browserName of ["webkit", "chromium"]) {
  test(`Clean mode glass fits ${browserName} phone portrait and landscape; taps navigate both ways`, async (context) => {
    const { browser, page } = await launch({ width: 390, height: 844, mobile: true, browserName });
    try {
      await page.goto(BASE, { waitUntil: "networkidle" });
      const group = page.getByRole("group", { name: "Site mode" });
      for (const [width, height] of [[390, 844], [844, 390]]) {
        await page.setViewportSize({ width, height });
        await group.waitFor();
        const rail = await group.boundingBox();
        const menu = await page.getByRole("button", { name: "Toggle menu" }).boundingBox();
        assert.ok(rail.x >= 0 && rail.x + rail.width <= menu.x && menu.x + menu.width <= width + 1);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const pet = page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']");
      await pet.waitFor();
      const explore = group.getByRole("button", { name: "Explore" });
      await explore.tap({ trial: true });
      // Measure from the real click, excluding Playwright's pre-tap actionability wait.
      await explore.evaluate((button) => {
        sessionStorage.removeItem("e2e:explore-click-time");
        button.addEventListener("click", (event) => {
          sessionStorage.setItem("e2e:explore-click-time", String(performance.timeOrigin + event.timeStamp));
        }, { capture: true, once: true });
      });
      const request = page.waitForRequest((req) => req.isNavigationRequest() && new URL(req.url()).searchParams.get("mode") === "explore", { timeout: 4000 }).catch(() => null);
      await explore.tap();
      await page.locator("[data-mode-pending=explore]").waitFor({ timeout: 1800 });
      assert.equal(await group.getByRole("button", { name: "Explore" }).getAttribute("aria-pressed"), "true");
      const animation = await pet.evaluate((el) => getComputedStyle(el, "::before").animationName);
      assert.notEqual(animation, "none", "the vortex animation is playing");
      assert.equal(new URL(page.url()).searchParams.has("mode"), false, "let the jump play before navigation");
      assert.ok(await request);
      await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
      const navigationMs = await page.evaluate(() => {
        const started = sessionStorage.getItem("e2e:explore-click-time");
        sessionStorage.removeItem("e2e:explore-click-time");
        // On the new document timeOrigin is the start, not the completion, of navigation.
        return started === null ? null : performance.timeOrigin - Number(started);
      });
      context.diagnostic(`Explore navigation started after ${navigationMs}ms (browser clock)`);
      assert.ok(Number.isFinite(navigationMs) && navigationMs >= 0 && navigationMs < 2000,
        `the intro must start navigation within two seconds (measured ${navigationMs}ms)`);
      let phase = "explore-ready";
      try {
        // Navigation commits before hydration and the first room frame.
        // The startup overlay intentionally blocks taps until the room is ready.
        await page.locator('[data-room][data-ready="true"][data-settled="true"]').waitFor({ timeout: 45000 });
        await page.locator("[data-room-loading]").waitFor({ state: "hidden", timeout: 3000 });
        assert.equal(await group.getByRole("button", { name: "Explore" }).getAttribute("aria-pressed"), "true");
        phase = "clean-tap";
        await group.getByRole("button", { name: /^clean$/i }).tap({ timeout: 25000 });
        phase = "clean-navigation";
        await page.waitForURL((url) => !url.searchParams.has("mode"));
        await group.getByRole("button", { name: /^clean$/i, pressed: true }).waitFor();
      } catch (error) {
        const mode = new URL(page.url()).searchParams.get("mode") === "explore" ? "explore" : "clean";
        throw new Error(`Mode return failed in ${phase} (document mode: ${mode})`, { cause: error });
      }
    } finally { await browser.close(); }
  });
}

// Freeze the report to the departing document, not to a Playwright binding
// that has to survive that document's teardown. Keep partial reports so CI
// can distinguish a missing pointer release, skipped animation, or low FPS.
const departureReportKey = "__e2e_mode_departure";
async function recordDeparture(group, readySignal = null) {
  await group.evaluate((rail, { key, readySignal }) => {
    const root = document.documentElement;
    const lens = rail.querySelector(".mode-glass-lens");
    const pet = document.querySelector("[data-mini-dotan] button[aria-label='Contact Dotan']:not([data-ghost])");
    const rim = pet?.querySelector("[data-mini-dotan-exit-rim]");
    const report = { release: null, frames: [], portalEnd: null, leaving: null };
    const save = () => sessionStorage.setItem(key, JSON.stringify(report));
    const state = () => ({
      pending: rail.dataset.modePending ?? null,
      portal: root.hasAttribute("data-dv-entering-explore"),
      hidden: document.hidden,
      reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
      petHasRect: Boolean(pet?.getClientRects().length),
      rim: Boolean(rim),
    });
    save();
    rim?.addEventListener("animationend", () => {
      report.portalEnd = performance.now();
      save();
    }, { capture: true, once: true });
    window.addEventListener("pagehide", () => {
      report.leaving = { t: performance.now(), ...state() };
      save();
    }, { once: true });
    rail.addEventListener("pointerup", (event) => {
      report.release = { t: performance.now(), type: event.pointerType, ...state() };
      save();
      function sample(t) {
        report.frames.push({
          t,
          hovered: rail.matches(":hover"),
          x: new DOMMatrix(getComputedStyle(lens).transform).m41,
          width: lens.getBoundingClientRect().width,
          pending: rail.dataset.modePending ?? null,
        });
        save();
        if (report.frames.length < 4) requestAnimationFrame(sample);
        else if (readySignal) console.debug(readySignal);
      }
      requestAnimationFrame(sample);
    }, { capture: true, once: true });
  }, { key: departureReportKey, readySignal });
}

async function readDeparture(page, pointerType) {
  try {
    await page.waitForURL((url) => url.searchParams.get("mode") === "explore", { waitUntil: "commit", timeout: 12000 });
  } catch (error) {
    const report = await page.evaluate((key) => sessionStorage.getItem(key), departureReportKey).catch(() => null);
    throw new Error("Explore navigation was not observed: " + report, { cause: error });
  }
  const raw = await page.evaluate((key) => sessionStorage.getItem(key), departureReportKey);
  const report = JSON.parse(raw);
  assert.equal(report?.release?.type, pointerType, "No matching pointer release: " + raw);
  assert.equal(report.frames.length, 4, "Missing four Explore departure frames: " + raw);
  assert.ok(report.frames.every(({pending}) => pending === "explore"), "Explore did not remain pending: " + raw);
  return report;
}

test("desktop hover keeps the released Explore lens on the selected side", async () => {
  const { browser, page } = await launch({ width: 1280, height: 800 });
  try {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").waitFor();
    const group = page.getByRole("group", { name: "Site mode" });
    assert.equal(await page.evaluate(() => matchMedia("(hover: hover)").matches), true);
    const bounds = await group.boundingBox();
    const center = bounds.y + bounds.height / 2;
    await page.mouse.move(bounds.x + bounds.width / 4, center);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width - 2, center, { steps: 8 });
    // Keep the live departing document observable until all four samples.
    // Unlike a fixed route delay, this works on software-rendered runners.
    const readySignal = "e2e: desktop Explore departure frames recorded";
    let framesReady;
    await page.route((url) => url.origin === new URL(BASE).origin && url.pathname === "/" && url.searchParams.get("mode") === "explore",
      async (route) => {
        if (route.request().isNavigationRequest()) await framesReady;
        await route.continue();
      });
    await recordDeparture(group, readySignal);
    framesReady = page.waitForEvent("console", {
      predicate: (message) => message.type() === "debug" && message.text() === readySignal,
      timeout: 8000,
    }).then(() => true, () => false);
    await page.mouse.up();
    const { frames: samples } = await readDeparture(page, "mouse");
    assert.ok(await framesReady, "did not observe four live departure frames");
    assert.ok(samples.every(({hovered, x, width}) => hovered && x >= width - 1),
      JSON.stringify(samples));
    await observeNavigation(page, BASE, "desktop-explore-hover", () => page.waitForURL((url) => url.searchParams.get("mode") === "explore"), "explore");
    await group.getByRole("button", { name: /^clean$/i }).click({ timeout: 25000 });
    await page.waitForURL((url) => !url.searchParams.has("mode"));
  } finally { await browser.close(); }
});

test("releasing a fully dragged lens never returns it to Clean before the jump", async () => {
  const { browser, page } = await launch({ width: 390, height: 844, mobile: true });
  try {
    await page.goto(BASE, { waitUntil: "networkidle" });
    const group = page.getByRole("group", { name: "Site mode" });
    await page.locator("[data-mini-dotan] button[aria-label='Contact Dotan']").waitFor();
    const bounds = await group.boundingBox();
    const input = await touchSession(page);
    await input.down(1, bounds.x + bounds.width / 4, bounds.y + bounds.height / 2);
    await input.move(1, bounds.x + bounds.width - 2, 220);
    const lens = group.locator(".mode-glass-lens");
    const x = () => lens.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
    const end = await x();
    assert.ok(end >= bounds.width / 2 - 1);
    // Measure pointer release and the frames in the old page, never the next rail.
    await recordDeparture(group);
    await input.up(1);
    const { frames } = await readDeparture(page, "touch");
    assert.ok(frames.every(({x: position}) => position >= end - 1),
      "the lens must not snap or ease toward Clean during departure: " + JSON.stringify({ end, frames }));
    await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
  } finally { await browser.close(); }
});

test("the phone lens stays on Clean while the old Explore document is visible", async () => {
  const { browser, page } = await launch({ width: 390, height: 844, mobile: true });
  try {
    await page.goto(new URL("?mode=explore", BASE).href, { waitUntil: "domcontentloaded" });
    await page.locator('[data-room][data-ready="true"]').waitFor({ timeout: 45000 });
    // Release the navigation only after the old document has recorded the four
    // samples. A fixed response delay can run out on a software-rendered runner.
    const readySignal = "e2e: clean departure frames recorded";
    let framesReady;
    await page.route((url) => url.pathname === "/" && !url.searchParams.has("mode"), async (route) => {
      if (route.request().isNavigationRequest()) await framesReady;
      await route.continue();
    });
    const group = page.getByRole("group", { name: "Site mode" });
    const clean = group.getByRole("button", { name: "Clean" });
    const explore = group.getByRole("button", { name: "Explore" });
    assert.equal(await explore.getAttribute("aria-pressed"), "true");
    const { x, y, width, height } = await group.boundingBox();
    const input = await touchSession(page);
    await input.down(1, x + width * 0.75, y + height / 2);
    await input.move(1, x + 2, 260);
    const end = await group.locator(".mode-glass-lens").evaluate((lens) => new DOMMatrix(getComputedStyle(lens).transform).m41);
    assert.ok(Math.abs(end) <= 1, "touch did not reach Clean");
    await recordDeparture(group, readySignal);
    framesReady = page.waitForEvent("console", {
      predicate: (message) => message.type() === "debug" && message.text() === readySignal,
      timeout: 15000,
    }).then(() => true, () => false);
    await input.up(1);
    // Read the old document's samples only after the new document commits;
    // Playwright evaluation can block while a navigation is in flight.
    await page.waitForURL((url) => !url.searchParams.has("mode"), { waitUntil: "commit", timeout: 20000 });
    const report = await page.evaluate((key) => JSON.parse(sessionStorage.getItem(key)), departureReportKey);
    assert.ok(await framesReady, "timed out waiting for four frames from the departing Explore document: " + JSON.stringify(report));
    assert.equal(report?.release?.type, "touch", "expected a real touch release");
    const { frames } = report;
    assert.equal(frames.length, 4, "expected four frames from the departing Explore document");
    assert.ok(frames.every(({ x, pending }) => Math.abs(x - end) <= 1 && pending === "clean"),
      "the lens returned to Explore while Clean was loading: " + JSON.stringify(frames));
    assert.equal(await clean.getAttribute("aria-pressed"), "true");
    assert.equal(await explore.getAttribute("aria-pressed"), "false");
  } finally { await browser.close(); }
});

test("Mini Dotan crouches, leaps inward and enters the portal from every dock", { timeout: 120000 }, async () => {
  const cases = [
    ["chromium", 320, 568, "bottom", "left"],
    ["chromium", 390, 844, "top", "right"],
    ["webkit", 844, 390, "bottom", "right"],
    ["webkit", 390, 844, "top", "left"],
  ];
  for (const [browserName, width, height, edge, side] of cases) {
    const { browser, context, page } = await launch({ browserName, width, height, mobile: true });
    try {
      await context.addInitScript(({ edge, side }) => {
        localStorage.setItem("mini-dotan-quiet", "true");
        localStorage.setItem("mini-dotan-top", String(edge === "top"));
        localStorage.setItem("mini-dotan-left", String(side === "left"));
      }, { edge, side });
      await page.goto(BASE, { waitUntil: "networkidle" });
      const dock = page.locator('[data-mini-dotan][data-side="' + side + '"][data-edge="' + edge + '"]');
      const pet = dock.getByRole("button", { name: "Contact Dotan" });
      await pet.waitFor();
      const explore = page.getByRole("group", { name: "Site mode" }).getByRole("button", { name: "Explore" });
      // Capture in the browser task that starts the animation. Round-trips on a slow
      // runner can otherwise miss the entire 870 ms sequence and hide the real assertion.
      await pet.evaluate((button) => {
        const root = document.documentElement;
        window.__exitSamples = new Promise((resolve, reject) => {
          const observer = new MutationObserver(() => {
            if (!root.hasAttribute("data-dv-entering-explore")) return;
            observer.disconnect();
            try {
              const sprite = button.querySelector("[data-pose]");
              const rim = button.querySelector("[data-mini-dotan-exit-rim]");
              const animations = [...sprite.getAnimations(), ...rim.getAnimations()];
              const set = (ms) => animations.forEach((a) => { a.currentTime = ms; });
              set(96);
              const crouch = getComputedStyle(sprite).backgroundPosition;
              set(321);
              const arc = new DOMMatrix(getComputedStyle(sprite).transform);
              const feet = sprite.getBoundingClientRect();
              const target = rim.getBoundingClientRect();
              const direction = parseFloat(getComputedStyle(button).getPropertyValue("--exit-x"));
              set(610);
              const occlusion = getComputedStyle(sprite).clipPath;
              const reach = getComputedStyle(sprite).backgroundPosition;
              set(768);
              const gone = getComputedStyle(sprite).opacity;
              resolve({ count: animations.length, direction, arcY: arc.m42, feetTop: feet.top, targetX: target.x, targetY: target.y,
                targetRight: target.right, targetBottom: target.bottom, crouch, reach, occlusion, gone });
            } catch (error) {
              reject(error);
            }
          });
          observer.observe(root, { attributes: true, attributeFilter: ["data-dv-entering-explore"] });
        });
        void window.__exitSamples.catch(() => {});
      });
      const nav = page.waitForRequest((req) => req.isNavigationRequest() && new URL(req.url()).searchParams.get("mode") === "explore");
      void nav.catch(() => {});
      const sampled = page.evaluate(() => window.__exitSamples);
      void sampled.catch(() => {});
      await explore.focus();
      await page.keyboard.press("Enter");
      const sample = await sampled;
      assert.ok(sample.count >= 3, "pose, travel and foreground rim all animate");
      assert.ok(side === "left" ? sample.direction > 0 : sample.direction < 0, "each dock leaps inward");
      assert.ok(sample.arcY < -15 && sample.feetTop >= 0, "the leap rises without leaving the viewport");
      assert.ok(sample.targetX >= 0 && sample.targetY >= 0 && sample.targetRight <= width && sample.targetBottom <= height);
      assert.notEqual(sample.crouch, sample.reach, "the sprite changes pose, not just transform");
      assert.match(sample.occlusion, /^inset\(/, "the front edge masks the body while entering");
      assert.notEqual(sample.occlusion, "inset(0%)");
      assert.equal(sample.gone, "0", "the sprite is gone before the portal closes");
      await nav;
      await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
    } finally { await browser.close(); }
  }
});

test("a hidden pet or reduced motion opens Explore without starting an exit", async () => {
  for (const { reducedMotion, hidden } of [
    { reducedMotion: "reduce", hidden: false },
    { reducedMotion: "no-preference", hidden: true },
  ]) {
    const { browser, context, page } = await launch({ reducedMotion, width: 320, height: 568, mobile: true });
    try {
      await context.addInitScript((hidden) => {
        localStorage.setItem("mini-dotan-quiet", "true");
        localStorage.setItem("mini-dotan-hidden", String(hidden));
        if (location.search) return;
        sessionStorage.removeItem("vortex-ran");
        new MutationObserver(() => {
          if (document.documentElement?.hasAttribute("data-dv-entering-explore")) sessionStorage.setItem("vortex-ran", "yes");
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-dv-entering-explore"] });
      }, hidden);
      await page.goto(BASE, { waitUntil: "networkidle" });
      await page.locator("[data-mini-dotan]").waitFor();
      const nav = page.waitForRequest((req) => req.isNavigationRequest() && new URL(req.url()).searchParams.get("mode") === "explore");
      await page.getByRole("group", { name: "Site mode" }).getByRole("button", { name: "Explore" }).tap();
      await nav;
      await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
      assert.equal(await page.evaluate(() => sessionStorage.getItem("vortex-ran")), null);
    } finally { await browser.close(); }
  }
});

for (const browserName of ["chromium", "webkit"]) {
  test(`Explore starts its own exit in ${browserName} when Mini Dotan is still arriving`, async (context) => {
    const { browser, page } = await launch({ width: 390, height: 844, mobile: true, browserName });
    try {
      await page.goto(BASE, { waitUntil: "domcontentloaded" });
      const lip = page.locator("[data-mini-dotan][data-arriving] [data-mini-dotan-exit-rim]");
      await lip.waitFor();
      await lip.evaluate((rim) => {
        const [arrival] = rim.getAnimations();
        if (!arrival) throw new Error("The arrival rim animation was not active");
        // Replay the last part of a real dock animation without a wall-clock race.
        arrival.currentTime = 620;
        const layers = () => [
          getComputedStyle(rim).animationName,
          getComputedStyle(rim.parentElement, "::before").animationName,
          getComputedStyle(rim.parentElement, "::after").animationName,
        ];
        const oldNames = layers();
        const start = performance.now();
        const report = { oldNames, exitNames: null, startedAt: performance.timeOrigin + start, endedAt: null };
        const save = () => sessionStorage.setItem("__e2e_arrival_overlap", JSON.stringify(report));
        rim.addEventListener("animationend", (event) => {
          if (event.target !== rim || event.pseudoElement) return;
          report.endedAt = performance.now() - start;
          save();
        });
        document.querySelector('[data-mode-glass] button:last-child').click();
        report.exitNames = layers();
        save();
      });
      await page.waitForURL((url) => url.searchParams.get("mode") === "explore", { timeout: 12000 });
      const report = await page.evaluate(() => {
        const fromDeparture = JSON.parse(sessionStorage.getItem("__e2e_arrival_overlap"));
        return { ...fromDeparture, navigationMs: performance.timeOrigin - fromDeparture.startedAt };
      });
      context.diagnostic("Overlapping Explore navigation started after " + report.navigationMs + "ms (browser clock)");
      assert.ok(report.exitNames.every((name, i) => name !== report.oldNames[i]),
        "Explore must restart all three portal layers: " + JSON.stringify(report));
      assert.ok(report.navigationMs >= 750 && report.navigationMs < 2000, "Explore must finish its full exit in less than 2s: " + JSON.stringify(report));
    } finally { await browser.close(); }
  });
}

test("Explore navigation falls back once if the portal close event is suppressed", async () => {
  const { browser, context, page } = await launch({ width: 390, height: 844, mobile: true });
  try {
    await context.addInitScript(() => localStorage.setItem("mini-dotan-quiet", "true"));
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Contact Dotan" }).waitFor();
    await page.addStyleTag({ content: "[data-mini-dotan-exit-rim] { animation: none !important; }" });
    let requests = 0;
    page.on("request", (req) => {
      if (req.isNavigationRequest() && new URL(req.url()).searchParams.get("mode") === "explore") requests++;
    });
    const nav = page.waitForRequest((req) => req.isNavigationRequest() && new URL(req.url()).searchParams.get("mode") === "explore");
    const explore = page.getByRole("group", { name: "Site mode" }).getByRole("button", { name: "Explore" });
    const started = Date.now();
    await explore.evaluate((el) => { el.click(); el.click(); });
    await page.locator("html[data-dv-entering-explore]").waitFor({ timeout: 500 });
    await nav;
    assert.ok(Date.now() - started < 1950, "missing animationend must not hold up navigation");
    await page.waitForURL((url) => url.searchParams.get("mode") === "explore");
    assert.equal(requests, 1);
  } finally { await browser.close(); }
});


test("Clean mobile menu morphs, reveals links, and closes with Escape or a link", { timeout: 90000 }, async () => {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const { browser, page } = await launch({ width: 390, height: 844, mobile: true, reducedMotion });
    try {
      await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 30000 });
      const button = page.getByRole("button", { name: "Toggle menu" });
      const drawer = page.locator("#clean-mobile-menu");
      const bar = button.locator('[data-menu-bar="top"]');
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      assert.ok((await button.boundingBox()).width >= 44);
      assert.equal(await drawer.evaluate((el) => el.inert), true);
      await button.tap();
      assert.equal(await button.getAttribute("aria-expanded"), "true");
      assert.equal(await drawer.evaluate((el) => el.inert), false);
      await page.waitForFunction(() => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-menu-bar="top"]')).transform);
        return Math.abs(matrix.b - Math.SQRT1_2) < 0.002;
      });
      const seconds = await bar.evaluate((el) => Number.parseFloat(getComputedStyle(el).transitionDuration));
      assert.ok(reducedMotion === "reduce" ? seconds <= 0.001 : seconds >= 0.2);
      const projects = drawer.getByRole("link", { name: "Projects" });
      await projects.focus();
      await page.keyboard.press("Escape");
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      assert.equal(await button.evaluate((el) => document.activeElement === el), true);
      await button.tap();
      await projects.tap();
      await page.waitForURL((url) => url.hash === "#projects");
      assert.equal(await button.getAttribute("aria-expanded"), "false");
    } finally {
      await browser.close();
    }
  }
});

// The reserved utility and action slots must not jump across views or when Reset appears.
for (const { width, height, mobile } of [
  { width: 320, height: 568, mobile: true },
  { width: 390, height: 844, mobile: true },
  { width: 568, height: 320, mobile: true },
  { width: 844, height: 390, mobile: true },
  { width: 1280, height: 800, mobile: false },
]) {
  test(`shared mode header aligns and keeps its controls at ${width}x${height}`, { timeout: 120000 }, async (t) => {
    const started = performance.now();
    const stamp = (phase) => { if (width === 1280) console.log(`[e2e-timing header-${width}x${height}] +${Math.round(performance.now() - started)}ms ${phase}`); };
    stamp("browser:launch");
    const { close, page } = await launch({ width, height, mobile, reducedMotion: "reduce", signal: t.signal });
    try {
      const loc = (s) => page.locator(s);
      const group = () => page.getByRole("group", { name: "Site mode" });
      const clickMode = (name) => group().getByRole("button", { name: new RegExp("^" + name + "$", "i") }).click();
      const rects = () => Promise.all(["brand", "mode", "utility", "action"].map((key) =>
        loc(`[data-header-${key}]`).boundingBox()));
      async function checkLayout([brand, mode, utility, action], controls) {
        for (const box of [brand, mode, utility, action]) {
          assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1, "header stays inside viewport");
        }
        assert.ok(brand.x + brand.width <= mode.x, "name yields space before the action rail");
        assert.ok(mode.x + mode.width < utility.x && utility.x + utility.width < action.x, "action slots have clear gaps");
        for (const box of [utility, action]) {
          assert.ok(Math.abs(box.y - mode.y) <= 1 && Math.abs(box.height - mode.height) <= 1,
            "control slots share the mode switch centerline and height");
        }
        for (const control of controls) {
          const box = await control.boundingBox();
          assert.ok(box && box.width >= 44 && box.height >= 44, "interactive target is at least 44px square");
        }
      }
      function compare(before, after) {
        for (const [i, keys] of [["x","y"], ["x","y","width","height"], ["x","y","width","height"], ["x","y","width","height"]].entries()) {
          assert.ok(before[i] && after[i]);
          for (const key of keys) assert.ok(Math.abs(before[i][key] - after[i][key]) <= 1,
            `slot ${i} ${key}: ${before[i][key]} versus ${after[i][key]}`);
        }
      }
      stamp("clean:navigate");
      if (width === 1280 && height === 800) await observeNavigation(page, BASE, "desktop-shared-header", () => page.goto(BASE)); else await page.goto(BASE);
      await group().waitFor();
      const theme = page.getByRole("switch", { name: "Dark mode" });
      const previousTheme = await theme.getAttribute("aria-checked");
      await theme.click();
      await page.waitForFunction((old) => document.querySelector('[aria-label="Dark mode"]').getAttribute("aria-checked") !== old, previousTheme);
      const clean = await rects();
      await checkLayout(clean, [theme, ...await group().getByRole("button").all()]);
      if (mobile) {
        const menu = page.getByRole("button", { name: "Toggle menu" });
        await menu.click();
        assert.equal(await menu.getAttribute("aria-expanded"), "true");
        await page.keyboard.press("Escape");
        assert.equal(await menu.getAttribute("aria-expanded"), "false");
      }
      stamp("explore:click");
      await clickMode("Explore");
      await page.waitForURL((u) => u.searchParams.get("mode") === "explore");
      stamp("explore:ready-wait");
      await loc('[data-room][data-ready="true"][data-settled="true"]').waitFor({ timeout: 45000 });
      stamp("explore:ready");
      const sound = page.getByRole("switch", { name: "Room sound", exact: true });
      await sound.waitFor();
      const room = await rects();
      compare(clean, room);
      const soundSettings = page.getByRole("button", { name: "Room sound settings" });
      await checkLayout(room, [sound, soundSettings, ...await group().getByRole("button").all()]);
      const soundPlate = await loc("[data-room-audio-plate]").boundingBox();
      assert.ok(soundPlate && Math.abs(soundPlate.height - room[1].height) <= 1 && Math.abs(soundPlate.y - room[1].y) <= 1);
      assert.equal(await loc("[data-room-reset]").getAttribute("data-room-reset"), "hidden");
      const priorSound = await sound.getAttribute("aria-checked");
      await sound.click();
      assert.match(priorSound ?? "", /^(true|false)$/);
      // Wait for React's DOM commit after one real click, not another click.
      const expectedSound = priorSound === "true" ? "false" : "true";
      await loc(`button[role="switch"][aria-label="Room sound"][aria-checked="${expectedSound}"]`).waitFor({ timeout: 3000 });
      stamp("sound:open");
      await page.getByRole("button", { name: "Room sound settings" }).click();
      const slider = page.getByRole("slider", { name: "Volume" });
      const priorVolume = Number(await slider.inputValue());
      await slider.press("ArrowRight");
      assert.equal(Number(await slider.inputValue()), priorVolume + 1);
      await page.keyboard.press("Escape");
      await slider.waitFor({ state: "hidden" });
      stamp("drag:locate");
      const [x, y] = await page.evaluate(() => window.__roomScreenOf("ball"));
      assert.ok(x >= 0 && x <= width && y >= 0 && y <= height, "ball starts on-screen");
      const dx = x < width / 2 ? 65 : -65;
      if (mobile) {
        const t = await touchSession(page);
        await t.down(1, x, y);
        for (let i = 1; i <= 8; i++) await t.move(1, x + dx * i / 8, y - 3 * i);
        await t.up(1);
      } else {
        await page.mouse.move(x,y);
        await page.mouse.down();
        await page.mouse.move(x+dx,y-24,{steps:8});
        await page.mouse.up();
      }
      stamp("drag:reset-visible");
      await loc('[data-room-reset="shown"]').waitFor({ timeout: 15000 });
      compare(room, await rects());
      stamp("reset:click");
      await page.getByRole("button", { name: "Reset room", exact: true }).click();
      await loc('[data-room-reset="hidden"]').waitFor({ timeout: 15000 });
      compare(room, await rects());
      stamp("clean:click");
      await clickMode("Clean");
      await page.waitForURL((u) => !u.searchParams.has("mode"));
      await theme.waitFor();
      stamp("clean:final-layout");
      compare(clean, await rects());
    } finally { await close(); }
  });
}
