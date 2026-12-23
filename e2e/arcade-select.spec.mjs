// One thick frame in the arcade game menu, on WebKit (iOS Safari's engine).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE, launch, realErrors, touchSession } from "./lib.mjs";

const BRIDGE = readFileSync(new URL("../public/arcade-bridge.js", import.meta.url), "utf8");

async function openRoom(page) {
  await page.route(/https:\/\/((count-dawn|beat-em-pie|orbital-breach|dotkemon)\.vercel\.app|react-node-url-mdata-fetch-dotanv\.netlify\.app)\//, (route) =>
    route.fulfill({ contentType: "text/html", body: `<!doctype html><title>stub</title><body style="height:100vh;margin:0"><h1>game stub</h1><script>${BRIDGE}</script>` }),
  );
  await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]', { timeout: 60000 });
  await page.waitForFunction(() => typeof window.__roomScreenOf === "function");
}

/** Thick means a >=2px outline, a >=2px box-shadow spread, a >=3px border, or the sweeping ::before. */
function frameOf(el) {
  const cs = getComputedStyle(el);
  const before = getComputedStyle(el, "::before");
  const outlineWidth = parseFloat(cs.outlineWidth) || 0;
  const outlineColor = cs.outlineColor || "";
  const outlineTransparent = /transparent|rgba?\(\s*0\s*,\s*0\s*,\s*0\s*(,\s*0\s*)?\)/.test(outlineColor);
  const outlineThick = cs.outlineStyle !== "none" && outlineWidth >= 2 && !outlineTransparent;
  const shadow = cs.boxShadow && cs.boxShadow !== "none" ? cs.boxShadow : "";
  const lengths = [...shadow.matchAll(/(-?\d*\.?\d+)px/g)].map((match) => Math.abs(parseFloat(match[1])));
  let spread = 0;
  for (let i = 3; i < lengths.length; i += 4) spread = Math.max(spread, lengths[i]);
  const borderWidth = parseFloat(cs.borderTopWidth) || 0;
  const beforeOn = before.content !== "none" && Number(before.opacity) > 0.05;
  const running = el.getAnimations({ subtree: true })
    .filter((animation) => animation.playState === "running" && typeof animation.animationName === "string")
    .map((animation) => animation.animationName);
  return {
    outlineWidth,
    outlineStyle: cs.outlineStyle,
    outlineColor,
    borderWidth,
    borderColor: cs.borderTopColor,
    boxShadow: cs.boxShadow,
    beforeAnimation: before.animationName,
    beforeOpacity: before.opacity,
    animationName: cs.animationName,
    running,
    thick: outlineThick || spread >= 2 || borderWidth >= 3 || beforeOn,
    selected: el.getAttribute("data-cabinet-selected"),
  };
}

test("webkit: only the selected game tile has a thick frame", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({
    browserName: "webkit",
    width: 390,
    height: 844,
    mobile: true,
    touch: true,
  });
  try {
    await openRoom(page);
    await page.getByRole("button", { name: /^Arcade/i }).tap();
    const panel = page.locator('[data-room-panel="arcade"]');
    await panel.getByRole("heading", { name: "Select a game" }).waitFor();
    const tiles = panel.locator("ul button");
    assert.equal(await tiles.count(), 4);
    assert.equal(await panel.getByRole("option", { name: "Count Dawn", exact: true }).count(), 1);
    assert.equal(await panel.getByRole("option", { name: "Dotkemon", exact: true }).count(), 1);
    await page.waitForFunction(() => {
      const buttons = [...document.querySelectorAll('[data-room-panel="arcade"] ul button')];
      return buttons.length === 4
        && buttons[0].getAttribute("data-cabinet-selected") === "true"
        && document.activeElement === buttons[0];
    });

    // The cabinet stick changes selection without the tile list's key handler.
    // A phone can leave focus on the first tile; the frame still has to move.
    await page.evaluate(() => {
      const joy = document.querySelector("[data-cabinet-joystick]");
      if (!joy) throw new Error("missing cabinet joystick");
      for (let step = 0; step < 3; step++) {
        joy.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", code: "ArrowRight", bubbles: true, cancelable: true }));
        joy.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", code: "ArrowRight", bubbles: true, cancelable: true }));
      }
    });
    await page.waitForFunction(() => {
      const buttons = [...document.querySelectorAll('[data-room-panel="arcade"] ul button')];
      const marked = buttons.filter((button) => button.getAttribute("data-cabinet-selected") === "true");
      return marked.length === 1 && marked[0] === buttons[3] && document.activeElement === buttons[3];
    });

    const moved = {
      first: await tiles.nth(0).evaluate(frameOf),
      fourth: await tiles.nth(3).evaluate(frameOf),
    };
    assert.equal(await tiles.nth(3).getAttribute("aria-selected"), "true");
    assert.equal(await tiles.nth(0).getAttribute("aria-selected"), "false");
    assert.equal(moved.first.selected, null);
    assert.equal(moved.first.thick, false, `Count Dawn kept a thick frame: ${JSON.stringify(moved.first)}`);
    assert.equal(moved.fourth.selected, "true");
    assert.equal(moved.fourth.thick, true, `Dotkemon has no thick frame: ${JSON.stringify(moved.fourth)}`);
    assert.ok(
      moved.fourth.running.some((name) => name === "arcade-select-spin" || name === "arcade-select-pulse"),
      `selected frame is not animating: ${JSON.stringify(moved.fourth)}`,
    );
    assert.deepEqual(moved.first.running, []);

    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => {
      const buttons = [...document.querySelectorAll('[data-room-panel="arcade"] ul button')];
      const marked = buttons.filter((button) => button.getAttribute("data-cabinet-selected") === "true");
      return marked.length === 1 && marked[0] === buttons[2] && document.activeElement === buttons[2];
    });
    const keyed = {
      first: await tiles.nth(0).evaluate(frameOf),
      third: await tiles.nth(2).evaluate(frameOf),
      fourth: await tiles.nth(3).evaluate(frameOf),
    };
    assert.equal(keyed.first.thick, false, JSON.stringify(keyed.first));
    assert.equal(keyed.fourth.thick, false, JSON.stringify(keyed.fourth));
    assert.equal(keyed.third.thick, true, JSON.stringify(keyed.third));

    // Focus stuck on the first tile must not bring its frame back.
    const stuck = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('[data-room-panel="arcade"] ul button')];
      const stop = (event) => {
        if (event.target === buttons[0]) event.stopImmediatePropagation();
      };
      document.addEventListener("focusin", stop, true);
      buttons[0].focus();
      const read = (el) => {
        const cs = getComputedStyle(el);
        const before = getComputedStyle(el, "::before");
        const outlineWidth = parseFloat(cs.outlineWidth) || 0;
        const outlineThick = cs.outlineStyle !== "none" && outlineWidth >= 2;
        const shadow = cs.boxShadow && cs.boxShadow !== "none" ? cs.boxShadow : "";
        const lengths = [...shadow.matchAll(/(-?\d*\.?\d+)px/g)].map((match) => Math.abs(parseFloat(match[1])));
        let spread = 0;
        for (let i = 3; i < lengths.length; i += 4) spread = Math.max(spread, lengths[i]);
        const beforeOn = before.content !== "none" && Number(before.opacity) > 0.05;
        return {
          thick: outlineThick || spread >= 2 || (parseFloat(cs.borderTopWidth) || 0) >= 3 || beforeOn,
          selected: el.getAttribute("data-cabinet-selected"),
          boxShadow: cs.boxShadow,
          outlineStyle: cs.outlineStyle,
          outlineWidth: cs.outlineWidth,
        };
      };
      const result = { first: read(buttons[0]), third: read(buttons[2]), active: document.activeElement === buttons[0] };
      document.removeEventListener("focusin", stop, true);
      buttons[2].focus();
      return result;
    });
    assert.equal(stuck.active, true);
    assert.equal(stuck.first.selected, null, JSON.stringify(stuck.first));
    assert.equal(stuck.first.thick, false, `focused Count Dawn drew a frame: ${JSON.stringify(stuck.first)}`);
    assert.equal(stuck.third.selected, "true");
    assert.equal(stuck.third.thick, true, JSON.stringify(stuck.third));

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForFunction(() => {
      const selected = document.querySelector('[data-room-panel="arcade"] [data-cabinet-selected="true"]');
      if (!selected) return false;
      const running = selected.getAnimations({ subtree: true }).some((animation) => animation.playState === "running" && typeof animation.animationName === "string");
      const before = getComputedStyle(selected, "::before");
      return !running && before.animationName === "none" && getComputedStyle(selected).animationName === "none";
    });
    const reduced = {
      first: await tiles.nth(0).evaluate(frameOf),
      third: await tiles.nth(2).evaluate(frameOf),
    };
    assert.deepEqual(reduced.third.running, [], JSON.stringify(reduced.third));
    assert.equal(reduced.third.beforeAnimation, "none");
    assert.equal(reduced.third.animationName, "none");
    assert.equal(reduced.third.thick, true, `reduced motion lost the static frame: ${JSON.stringify(reduced.third)}`);
    assert.equal(reduced.first.thick, false, JSON.stringify(reduced.first));
    assert.deepEqual(realErrors(logs), []);
  } finally {
    await browser.close();
  }
});

/** Used color of a tile that should not be showing the selection frame. */
function deselectPaint(el) {
  const cs = getComputedStyle(el);
  const before = getComputedStyle(el, "::before");
  const cyanIn = (value) => {
    if (!value || value === "none") return false;
    if (/#3ae8ff/i.test(value)) return true;
    for (const match of value.matchAll(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/g)) {
      const r = Number(match[1]);
      const g = Number(match[2]);
      const b = Number(match[3]);
      const a = match[4] === undefined ? 1 : Number(match[4]);
      if (a >= 0.25 && b > 170 && g > 150 && r < 210 && b - r > 30) return true;
    }
    return false;
  };
  const beforeOn = before.content !== "none" && Number(before.opacity) > 0.05;
  const outlineWidth = parseFloat(cs.outlineWidth) || 0;
  const outlineOn = cs.outlineStyle !== "none" && outlineWidth > 0;
  return {
    selected: el.getAttribute("data-cabinet-selected"),
    borderColor: cs.borderTopColor,
    boxShadow: cs.boxShadow,
    outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
    transitionProperty: cs.transitionProperty,
    transitionDuration: cs.transitionDuration,
    beforeContent: before.content,
    beforeOpacity: before.opacity,
    beforeAnimation: before.animationName,
    cyan: cyanIn(cs.borderTopColor) || cyanIn(cs.boxShadow) || (outlineOn && cyanIn(cs.outlineColor)) || (beforeOn && (cyanIn(before.backgroundImage) || cyanIn(before.boxShadow) || /arcade-select/.test(before.animationName))),
  };
}

for (const firstRun of [0, 5]) test("chromium: hovered tile has no cyan border and keyboard deselect is immediate (runs " + (firstRun + 1) + "–" + (firstRun + 5) + ")", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ browserName: "chromium", width: 1280, height: 800 });
  // Bound individual browser actions so a stuck step gives a Playwright call log.
  page.setDefaultTimeout(45_000);
  let step = "open room";
  try {
    await openRoom(page);
    step = "enter arcade";
    await page.getByRole("button", { name: /^Arcade/i }).click();
    const panel = page.locator('[data-room-panel="arcade"]');
    await panel.getByRole("heading", { name: "Select a game" }).waitFor();
    const tiles = panel.locator("ul button");
    assert.equal(await tiles.count(), 4);
    await page.waitForFunction(() => {
      const buttons = [...document.querySelectorAll('[data-room-panel="arcade"] ul button')];
      return buttons[0]?.getAttribute("data-cabinet-selected") === "true";
    });

    step = "hover unselected tile";
    await tiles.nth(1).hover();
    const hovered = await tiles.nth(1).evaluate(deselectPaint);
    const resting = await tiles.nth(3).evaluate(deselectPaint);
    assert.equal(hovered.selected, null, JSON.stringify(hovered));
    assert.equal(hovered.cyan, false, `hovered tile kept a cyan edge: ${JSON.stringify(hovered)}`);
    assert.equal(hovered.borderColor, resting.borderColor, JSON.stringify({ hovered, resting }));
    assert.equal(hovered.boxShadow, "none", JSON.stringify(hovered));
    assert.equal(await tiles.nth(0).getAttribute("data-cabinet-selected"), "true");

    step = "move pointer away and focus selected tile";
    await panel.getByRole("heading", { name: "Select a game" }).hover();
    await tiles.nth(0).focus();
    await page.waitForFunction(() => {
      const buttons = [...document.querySelectorAll('[data-room-panel="arcade"] ul button')];
      return document.activeElement === buttons[0] && buttons[0].getAttribute("data-cabinet-selected") === "true";
    });

    await page.evaluate(() => {
      const list = document.querySelector('[data-room-panel="arcade"] ul');
      const paint = (el) => {
        const cs = getComputedStyle(el);
        const before = getComputedStyle(el, "::before");
        const cyanIn = (value) => {
          if (!value || value === "none") return false;
          if (/#3ae8ff/i.test(value)) return true;
          for (const match of value.matchAll(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/g)) {
            const r = Number(match[1]);
            const g = Number(match[2]);
            const b = Number(match[3]);
            const a = match[4] === undefined ? 1 : Number(match[4]);
            if (a >= 0.25 && b > 170 && g > 150 && r < 210 && b - r > 30) return true;
          }
          return false;
        };
        const beforeOn = before.content !== "none" && Number(before.opacity) > 0.05;
        const outlineWidth = parseFloat(cs.outlineWidth) || 0;
        const outlineOn = cs.outlineStyle !== "none" && outlineWidth > 0;
        return {
          selected: el.getAttribute("data-cabinet-selected"),
          borderColor: cs.borderTopColor,
          boxShadow: cs.boxShadow,
          outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
          transitionProperty: cs.transitionProperty,
          transitionDuration: cs.transitionDuration,
          beforeContent: before.content,
          beforeOpacity: before.opacity,
          beforeAnimation: before.animationName,
          cyan: cyanIn(cs.borderTopColor) || cyanIn(cs.boxShadow) || (outlineOn && cyanIn(cs.outlineColor)) || (beforeOn && (cyanIn(before.backgroundImage) || cyanIn(before.boxShadow) || /arcade-select/.test(before.animationName))),
        };
      };
      // Capture remembers the tile that still has focus. Window bubble runs after
      // React's root listener has committed the new selection.
      list.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" || !window.__armDeselect) return;
        window.__deselectIndex = [...list.querySelectorAll("button")].indexOf(document.activeElement);
      }, true);
      window.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" || !window.__armDeselect) return;
        window.__armDeselect = false;
        const t0 = performance.now();
        const index = window.__deselectIndex;
        const buttons = () => [...list.querySelectorAll("button")];
        const marks = [0, 50, 200, 500, 1200];
        const samples = [];
        const take = (ms) => {
          samples.push({ ms, elapsed: Math.round(performance.now() - t0), index, ...paint(buttons()[index]) });
          if (samples.length === marks.length) {
            samples.sort((a, b) => a.ms - b.ms);
            window.__resolveDeselect(samples);
          }
        };
        take(0);
        for (const ms of marks.slice(1)) setTimeout(() => take(ms), ms);
      });
    });

    const runs = [];
    for (let run = firstRun; run < firstRun + 5; run++) {
      step = `keyboard deselect sample ${run + 1}`;
      await page.evaluate(() => {
        window.__armDeselect = true;
        window.__deselectRun = new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("No complete deselection sample within 8 seconds")), 8000);
          window.__resolveDeselect = (samples) => { clearTimeout(timer); resolve(samples); };
        });
        window.__deselectRun.catch(() => {}); // evaluator consumes rejection after the real key press
      });
      await page.keyboard.press("ArrowRight");
      const samples = await page.evaluate(() => window.__deselectRun);
      runs.push(samples);
      for (const sample of samples) {
        assert.equal(sample.index, 0, `run ${run} sampled the wrong tile`);
        assert.equal(sample.selected, null, `run ${run} ${sample.ms}ms still selected: ${JSON.stringify(sample)}`);
        assert.equal(sample.transitionProperty, "none", `run ${run} ${JSON.stringify(sample)}`);
        assert.equal(sample.cyan, false, `run ${run} previous tile still cyan at ${sample.ms}ms (elapsed ${sample.elapsed}ms): ${JSON.stringify(sample)}`);
        assert.ok(sample.elapsed + 25 >= sample.ms, `run ${run} timer early: ${JSON.stringify(sample)}`);
      }
      if (run === firstRun + 4) break; // no reset needed after the last measured sample
      await page.keyboard.press("ArrowLeft");
      await page.waitForFunction(() => {
        const buttons = [...document.querySelectorAll('[data-room-panel="arcade"] ul button')];
        return document.activeElement === buttons[0] && buttons[0].getAttribute("data-cabinet-selected") === "true";
      });
    }
    console.log(JSON.stringify(runs.map((samples, run) => ({
      run,
      samples: samples.map((sample) => ({ ms: sample.ms, elapsed: sample.elapsed, borderColor: sample.borderColor, boxShadow: sample.boxShadow, beforeContent: sample.beforeContent, cyan: sample.cyan })),
    }))));
    assert.deepEqual(realErrors(logs), []);
  } catch (error) {
    console.error(`[arcade deselection] ${step}`);
    throw error;
  } finally {
    await browser.close();
  }
});

test("touch callout cannot interrupt held cabinet input without disabling text selection or mouse context menus", { timeout: 180000 }, async () => {
  const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    const parentOrigin = JSON.stringify(new URL(BASE).origin);
    await page.route("https://count-dawn.vercel.app/**", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><title>Cabinet input fixture</title><script>
        addEventListener("message", (event) => {
          if (event.source !== parent || event.origin !== ${parentOrigin} || event.data?.type !== "dv-arcade") return;
          if (event.data.kind === "input-probe")
            parent.postMessage({type:"dv-arcade",v:1,kind:"input-ready",nonce:event.data.nonce}, ${parentOrigin});
          if (event.data.kind === "input-state")
            document.body.dataset.movement = event.data.x > 0.6 ? 'right' : event.data.x < -0.6 ? 'left' : String(event.data.x);
        });
      </script>`,
    }));
    await page.getByRole("button", { name: /^Arcade:/ }).tap();
    const tile = page.getByRole("option", { name: "Count Dawn", exact: true });
    const dispatchMenu = (el, pointerType) =>
      el.dispatchEvent(new PointerEvent("contextmenu", { pointerType, bubbles: true, cancelable: true }));
    assert.equal(await tile.evaluate(dispatchMenu, "touch"), false, "touch menu must be suppressed");
    assert.equal(await tile.evaluate(dispatchMenu, "mouse"), true, "mouse menu must be retained");
    assert.equal(await tile.evaluate((el) => getComputedStyle(el).userSelect), "none");
    assert.equal(await page.evaluate(() => {
      const selection = document.createElement("textarea");
      selection.value = "copyable";
      document.body.appendChild(selection);
      const allowed = selection.dispatchEvent(new PointerEvent("contextmenu", { pointerType: "touch", bubbles: true, cancelable: true }));
      selection.remove();
      return allowed;
    }), true, "editing/copy menu must be retained");
    await tile.tap();
    const frame = page.frameLocator('[data-room-panel="arcade"] iframe');
    const joy = page.locator('[data-cabinet-connected="true"] [data-play-joystick]');
    await joy.waitFor();
    const t = await touchSession(page);
    await frame.locator('body[data-movement="0"]').waitFor({ state: "attached", timeout: 8000 });
    const center = async () => {
      // R3F may still project the control after mount. Trial hit testing waits
      // out movement and checks the actual touch target instead of sampling
      // the button rectangle as soon as CSS visibility flips.
      await joy.tap({ trial: true, timeout: 12000 });
      const pos = await joy.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
        return { x, y, hit: document.elementFromPoint(x, y) === el };
      });
      assert.equal(pos.hit, true, "joystick center must be reachable before CDP touch");
      return pos;
    };
    const { x, y } = await center();
    await t.down(1, x, y);
    await t.move(1, x + 40, y);
    const movement = () => frame.locator("body").getAttribute("data-movement");
    await frame.locator('body[data-movement="right"]').waitFor({ state: "attached", timeout: 8000 });
    // WebKit native UI isn't visible to headless Chromium; model the event it
    // can hand to the page, then verify the hold stays active; a real cancellation must still clear it.
    assert.equal(await joy.evaluate(dispatchMenu, "touch"), false);
    await t.move(1, x - 40, y);
    await frame.locator('body[data-movement="left"]').waitFor({ state: "attached", timeout: 8000 });
    await t.up(1);
    await frame.locator('body[data-movement="0"]').waitFor({ state: "attached", timeout: 8000 });
    const next = await center();
    await t.down(2, next.x, next.y);
    await t.move(2, next.x + 40, next.y);
    await frame.locator('body[data-movement="right"]').waitFor({ state: "attached", timeout: 8000 });
    await t.cancel();
    await frame.locator('body[data-movement="0"]').waitFor({ state: "attached", timeout: 8000 });
    assert.equal(await movement(), "0");
    assert.deepEqual(realErrors(logs), []);
  } finally { await browser.close(); }
});

test("unconnected cabinet animates every native touch without sending game input", { timeout: 90000 }, async () => {
  const { browser, page } = await launch({ width: 844, height: 390, mobile: true, reducedMotion: "reduce" });
  try {
    await openRoom(page);
    await page.route("https://count-dawn.vercel.app/**", (route) => route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><button id="native">Native game control</button><script>window.packets=[];addEventListener("message", e=>window.packets.push(e.data.kind));</script>',
    }));
    await page.getByRole("button", { name: /^Arcade:/ }).tap();
    await page.getByRole("option", { name: "Count Dawn", exact: true }).tap();
    const generic = page.locator('[data-cabinet-connected="false"]');
    await generic.waitFor();
    const t = await touchSession(page);
    async function center(control) {
      await control.waitFor();
      const box = await control.boundingBox();
      assert.ok(box);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    const stick = await center(generic.getByRole("button", { name: "Cabinet joystick", exact: true }));
    await t.down(1, stick.x, stick.y);
    await t.move(1, stick.x + 32, stick.y);
    await page.waitForFunction(() => window.__roomArcade().x > 0.6);
    await t.up(1);
    await page.waitForFunction(() => window.__roomArcade().x === 0);
    for (let i = 0; i < 4; i++) {
      const button = await center(generic.getByRole("button", { name: "Cabinet button " + (i + 1), exact: true }));
      await t.down(1, button.x, button.y);
      await page.waitForFunction((mask) => window.__roomArcade().buttons === mask, 1 << i);
      if (i === 3) await t.cancel();
      else await t.up(1);
      await page.waitForFunction(() => window.__roomArcade().buttons === 0);
    }
    const frame = page.frameLocator('[data-room-panel="arcade"] iframe');
    const native = frame.getByRole("button", { name: "Native game control" });
    await native.tap();
    assert.equal(await native.evaluate((element) => element.ownerDocument.activeElement === element), true);
    await page.waitForTimeout(7800); // No v1 ack; exercise the sender probe timeout.
    const packets = await native.evaluate((element) => element.ownerDocument.defaultView.packets);
    assert.ok(packets.includes("input-probe"), "candidate game was probed");
    assert.ok(!packets.includes("input-state"), "unacknowledged game never receives control input");
    const afterTimeout = await center(generic.getByRole("button", { name: "Cabinet button 1", exact: true }));
    await t.down(1, afterTimeout.x, afterTimeout.y);
    await page.waitForFunction(() => window.__roomArcade().buttons === 1);
    await t.up(1);
    await page.waitForFunction(() => window.__roomArcade().buttons === 0);
    await page.getByRole("button", { name: "Close game and go back to the game list" }).tap();
    await page.getByRole("option", { name: "Count Dawn", exact: true }).waitFor();
    await page.route("https://orbital-breach.vercel.app/**", (route) => route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><button id="native">Unbridged game</button><script>window.packets=[];addEventListener("message",e=>window.packets.push(e.data.kind));</script>',
    }));
    await page.getByRole("option", { name: "Orbital Breach", exact: true }).tap();
    const unsupported = await center(generic.getByRole("button", { name: "Cabinet button 4", exact: true }));
    await t.down(1, unsupported.x, unsupported.y);
    await page.waitForFunction(() => window.__roomArcade().buttons === 8);
    await t.up(1);
    await page.waitForFunction(() => window.__roomArcade().buttons === 0);
    const unsupportedFrame = page.frameLocator('[data-room-panel="arcade"] iframe');
    assert.deepEqual(await unsupportedFrame.getByRole("button", { name: "Unbridged game" }).evaluate((e) => e.ownerDocument.defaultView.packets), []);
    await page.getByRole("button", { name: "Back", exact: true }).tap();
    await page.getByRole("button", { name: /^Arcade:/ }).waitFor();
  } finally { await browser.close(); }
});
test("Dotkemon forwards four independent actions after its exact v1 ack", { timeout: 90000 }, async () => {
  const { browser, page } = await launch({ width: 844, height: 390, mobile: true, reducedMotion: "reduce" });
  const parentOrigin = JSON.stringify(new URL(BASE).origin);
  try {
    await openRoom(page);
    await page.route("https://dotkemon.vercel.app/**", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><h1>Dotkemon fixture</h1><script>
        window.packets = [];
        addEventListener("message", (e) => {
          if (e.source !== parent || e.origin !== ${parentOrigin} || e.data.type !== "dv-arcade" || e.data.v !== 1) return;
          if (e.data.kind === "input-probe") window.probe = e.data;
          if (e.data.kind === "input-state") window.packets.push(e.data);
        });
        window.ack = (nonce) => parent.postMessage({type:"dv-arcade",v:1,kind:"input-ready",nonce}, ${parentOrigin});
      </script>`,
    }));
    await page.getByRole("button", { name: /^Arcade:/ }).tap();
    await page.getByRole("option", { name: "Dotkemon", exact: true }).tap();
    const iframe = page.locator('[data-room-panel="arcade"] iframe');
    assert.equal(await iframe.getAttribute("src"), "https://dotkemon.vercel.app/?arcade=1");
    const child = iframe.contentFrame().locator("body");
    await child.evaluate(() => new Promise((done) => {
      const timer = setInterval(() => { if (window.probe) { clearInterval(timer); done(); } }, 25);
    }));
    await child.evaluate(() => window.ack("wrong-nonce"));
    const generic = page.locator('[data-cabinet-connected="false"]');
    await generic.getByRole("button", { name: "Cabinet button 4", exact: true }).tap();
    assert.deepEqual(await child.evaluate(() => window.packets), []);
    await child.evaluate(() => window.ack(window.probe.nonce));
    const confirmed = page.locator('[data-cabinet-connected="true"]');
    const touch = await touchSession(page);
    const press = async (name, id) => {
      const button = confirmed.getByRole("button", { name, exact: true });
      await button.waitFor();
      const box = await button.boundingBox();
      await touch.down(id, box.x + box.width / 2, box.y + box.height / 2);
    };
    const wire = (mask) => child.evaluate((_, expected) => new Promise((done) => {
      const timer = setInterval(() => { if (window.packets.at(-1)?.buttons === expected) { clearInterval(timer); done(); } }, 25);
    }), mask);
    for (const [index, name] of ["Attack / confirm", "Special / cancel", "Jump / confirm", "Shield / start"].entries()) {
      await press(name, index + 1);
      await wire(1 << index);
      await touch.up(index + 1);
      await wire(0);
    }
    await press("Jump / confirm", 1);
    await press("Shield / start", 2);
    await wire(12);
    await touch.up(1);
    await wire(8);
    await touch.up(2);
    await wire(0);
  } finally { await browser.close(); }
});