// One thick frame in the arcade game menu, on WebKit (iOS Safari's engine).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE, launch, realErrors } from "./lib.mjs";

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
