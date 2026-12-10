import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BRIDGE_CODES, createMapper, parseBridgeMessage } from "@/components/room/arcadeInput";
import { neonLevel } from "@/components/room/flicker";

const key = (code: string, down: boolean) => ({ type: "dv-arcade", v: 1, kind: "key", code, down });

test("parseBridgeMessage accepts only the bridge's shapes and game keys", () => {
  assert.deepEqual(parseBridgeMessage(key("ArrowUp", true)), { kind: "key", code: "ArrowUp", down: true });
  assert.equal(parseBridgeMessage(key("KeyP", true)), null, "not a game key: never crosses");
  assert.equal(parseBridgeMessage({ ...key("ArrowUp", true), v: 2 }), null);
  assert.equal(parseBridgeMessage("ArrowUp"), null);
  assert.equal(parseBridgeMessage(null), null);
  assert.equal(parseBridgeMessage({ type: "dv-arcade", v: 1, kind: "pointer", phase: "down", x: Infinity, y: 0, button: 0 }), null);
  assert.ok(parseBridgeMessage({ type: "dv-arcade", v: 1, kind: "pointer", phase: "move", x: 0.4, y: 0.6, button: 0 }));
  assert.ok(parseBridgeMessage({ type: "dv-arcade", v: 1, kind: "look", dx: 4, dy: -2 }));
});

test("keys tilt the stick (diagonals normalised) and press the matching buttons", () => {
  const m = createMapper("keys");
  m.feed({ kind: "key", code: "ArrowRight", down: true });
  const diag = m.feed({ kind: "key", code: "KeyW", down: true });
  assert.ok(Math.abs(diag.x - Math.SQRT1_2) < 1e-9 && Math.abs(diag.y - Math.SQRT1_2) < 1e-9);
  assert.equal(m.feed({ kind: "key", code: "Space", down: true }).buttons, 0b0001);
  assert.equal(m.feed({ kind: "key", code: "KeyX", down: true }).buttons, 0b0011);
  m.feed({ kind: "key", code: "ArrowRight", down: false });
  const s = m.feed({ kind: "key", code: "KeyW", down: false });
  assert.deepEqual([s.x, s.y], [0, 0]);
  assert.deepEqual(m.clear(), { x: 0, y: 0, buttons: 0 });
});

test("tap games: a press is button A and a touch drag works like a stick", () => {
  const m = createMapper("tap");
  assert.equal(m.feed({ kind: "pointer", phase: "down", x: 0.5, y: 0.5, button: 0 }).buttons, 1);
  const s = m.feed({ kind: "pointer", phase: "move", x: 0.5, y: 0.35, button: 0 });
  assert.ok(s.y > 0.99 && Math.abs(s.x) < 1e-9, "dragging up pushes the stick up");
  assert.equal(m.feed({ kind: "pointer", phase: "up", x: 0.5, y: 0.35, button: 0 }).buttons, 0);
});

test("aim games: the stick leans towards the mouse, and locked mouse motion eases back", () => {
  const m = createMapper("aim");
  const s = m.feed({ kind: "pointer", phase: "move", x: 0.9, y: 0.5, button: 0 });
  assert.ok(s.x > 0.9);
  assert.equal(m.feed({ kind: "key", code: "KeyA", down: true }).x, -1, "a movement key wins over the aim");
  const lock = createMapper("aim");
  assert.ok(lock.feed({ kind: "look", dx: -40, dy: 0 }).x < -0.5);
  let last = 1;
  for (let i = 0; i < 60; i++) last = Math.abs(lock.decay(1 / 60)?.x ?? 0);
  assert.equal(last, 0);
});

test("the game-side bridge sends only the codes the parent accepts, to an allowlisted parent", () => {
  const src = readFileSync(new URL("../public/arcade-bridge.js", import.meta.url), "utf8");
  const codes = JSON.parse(/var CODES = (\[[^\]]+\])/.exec(src)![1]);
  assert.deepEqual([...codes].sort(), [...BRIDGE_CODES].sort());
  assert.match(src, /postMessage\(msg, parent\)/, "never to '*'");
  assert.match(src, /dotanv\\.vercel\\.app/);
  assert.match(src, /typing\(e\.target\)/, "keys typed into text fields are never reported");
});

test("neon buzzes within a few percent and stutters now and then", () => {
  let min = 2;
  let max = 0;
  let dips = 0;
  for (let t = 0; t < 120; t += 1 / 60) {
    const v = neonLevel(t, 1);
    min = Math.min(min, v);
    max = Math.max(max, v);
    if (v < 0.6) dips++;
  }
  assert.ok(max < 1.06, "buzz stays subtle");
  assert.ok(min < 0.5 && dips > 0, "it does stutter");
  assert.ok(dips / (120 * 60) < 0.03, "but rarely");
});

test("the bridge can be inlined in a page: no closing script tag inside", () => {
  assert.doesNotMatch(readFileSync(new URL("../public/arcade-bridge.js", import.meta.url), "utf8"), /<\/script/i);
});

test("effective game controls validate bounds and reject malformed masks", () => {
  const msg = { type: "dv-arcade", v: 1, kind: "controls", x: 0.5, y: -0.5, buttons: 0b0110 };
  assert.deepEqual(parseBridgeMessage(msg), { kind: "controls", x: 0.5, y: -0.5, buttons: 0b0110 });
  for (const bad of [{buttons: 16}, {buttons: -1}, {buttons: 1.5}, {x: 2}, {y: NaN}, {x: "1"}, {v: 2}]) {
    assert.equal(parseBridgeMessage({ ...msg, ...bad }), null);
  }
});

test("effective touch controls override raw DOM input and forget a lost release", () => {
  const mapper = createMapper("aim");
  const actual = mapper.feed({ kind: "controls", x: 1, y: 1, buttons: 0b0110 });
  assert.deepEqual(actual, { x: 1 / Math.SQRT2, y: 1 / Math.SQRT2, buttons: 0b0110 });
  assert.deepEqual(mapper.feed({ kind: "key", code: "KeyA", down: true }), actual);
  assert.equal(mapper.decay(0.6), null);
  assert.deepEqual(mapper.decay(0.2), { x: 0, y: 0, buttons: 0 });
  assert.deepEqual(mapper.feed({ kind: "pointer", phase: "down", x: 0.8, y: 0.8, button: 0 }), { x: 0, y: 0, buttons: 0 });
  assert.deepEqual(mapper.clear(), { x: 0, y: 0, buttons: 0 });
  assert.equal(mapper.feed({ kind: "key", code: "KeyA", down: true }).x, -1);
});
