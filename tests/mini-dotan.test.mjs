import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bubbleClearance,
  bubblePad,
  keyboardLift,
  chooseTailSide,
  placeSpeechBubble,
  shouldReposition,
  tailAimError,
  tailTip,
  clampPetDrag,
  cycles,
  visualViewportAnchor,
  liftTarget,
  lookPose,
  scrollGesture,
  startWalk,
  walkFrame,
  walkStep,
} from "../lib/miniDotan.ts";

test("mobile drag stays within the viewport and selects the nearest dock", () => {
  assert.deepEqual(clampPetDrag(-100, -100, 100, 88, 320, 568, 24), {
    left: 24,
    top: 72,
    side: "left",
    edge: "top",
  });
  assert.deepEqual(clampPetDrag(900, 900, 100, 88, 320, 568, 24), {
    left: 196,
    top: 456,
    side: "right",
    edge: "bottom",
  });
  assert.equal(clampPetDrag(60, 200, 100, 88, 390, 844, 24).side, "left");
  assert.equal(clampPetDrag(240, 200, 100, 88, 390, 844, 24).side, "right");
  assert.equal(clampPetDrag(240, 377, 100, 88, 390, 844, 24).edge, "top");
  assert.equal(clampPetDrag(240, 378, 100, 88, 390, 844, 24).edge, "bottom");
});

test("touch drag lifts him 40 px above the finger, centred, clamped, never flipped", () => {
  // 56x88 pet, 390x844 phone.
  assert.deepEqual(liftTarget(200, 600, 56, 88, 390, 844), { left: 172, top: 472, side: "right", edge: "bottom" });
  // Finger high up: clamped at the top (72), not flipped under the finger.
  assert.equal(liftTarget(200, 100, 56, 88, 390, 844).top, 72);
  // Edges: clamped 24 px in.
  assert.equal(liftTarget(5, 600, 56, 88, 390, 844).left, 24);
  assert.equal(liftTarget(389, 600, 56, 88, 390, 844).left, 390 - 56 - 24);
  // The corner follows the finger's side.
  assert.equal(liftTarget(150, 600, 56, 88, 390, 844).side, "left");
});

test("direction convention, neutral deadzone and angular hysteresis", () => {
  assert.equal(lookPose(0, -100, null), 0);
  assert.equal(lookPose(100, 0, null), 4);
  assert.equal(lookPose(0, 100, null), 8);
  assert.equal(lookPose(-100, 0, null), 12);
  assert.equal(lookPose(2, 4, 8), null);
  assert.equal(lookPose(23, -100, 0), 0);
  assert.equal(lookPose(30, -100, 0), 1);
  // Touch glances use a wider 20° band: 17° off still holds the pose.
  assert.equal(lookPose(30, -100, 0, 20), 0);
});

test("drag walk steps with distance, turns with hysteresis, dangles when carried", () => {
  const drive = (w, steps) => {
    for (const [dx, dy, now] of steps) w = walkStep(w, dx, dy, now);
    return w;
  };
  // 6 px per 100 ms: a frame every second step, i.e. per 12 px, not per tick.
  let w = drive(startWalk(1), [[6, 0, 100], [6, 0, 200], [6, 0, 300], [6, 0, 400]]);
  assert.equal(w.col, 2);
  assert.deepEqual(walkFrame(w), [cycles.right.row, 2]);
  // A fast finger can't spin the legs: at most one frame per 60 ms, extra dropped.
  w = drive(startWalk(1), [[40, 0, 1000], [40, 0, 1010], [40, 0, 1020], [40, 0, 1070]]);
  assert.equal(w.col, 2);
  // Jitter back and forth under 16 px never turns him around...
  w = drive(startWalk(1), [[30, 0, 0], [-10, 0, 200], [8, 0, 400], [-12, 0, 600]]);
  assert.equal(w.dir, 1);
  // ...a real reversal does, and the leg phase carries on.
  const before = w.col;
  w = drive(w, [[-20, 0, 800]]);
  assert.equal(w.dir, -1);
  assert.deepEqual(walkFrame(w), [cycles.left.row, (before + 1) % 8]);
  // Mostly vertical: carried, and he jumps through the whole hop cycle with the
  // vertical travel (reduced motion holds the airborne frame); horizontal again: walking.
  w = drive(startWalk(1), [[1, 12, 0], [1, 12, 100], [1, 12, 200]]);
  assert.equal(w.carried, true);
  assert.deepEqual(walkFrame(w), [cycles.hopping.row, 1]);
  const jump = [];
  for (let i = 0; i < 6; i++) {
    w = walkStep(w, 0, 12, 300 + i * 100);
    jump.push(walkFrame(w)[1]);
  }
  assert.deepEqual(jump, [2, 3, 4, 0, 1, 2]);
  assert.deepEqual(walkFrame(w, false, true), [cycles.hopping.row, 1]);
  w = drive(w, [[14, 0, 900], [14, 0, 1000], [14, 0, 1100]]);
  assert.equal(w.carried, false);
  // Quiet + reduced motion: one frame, facing the way.
  assert.deepEqual(walkFrame(w, true), [cycles.right.row, 0]);
});

test("one hop per burst, cooldown, both directions and intent gating", () => {
  let g = { y: 0, at: 0, distance: 0, hopped: false, lastHop: -Infinity };
  g = scrollGesture(g, 60, 2000, true);
  assert.equal(g.hop, false);
  g = scrollGesture(g, 120, 2100, true);
  assert.equal(g.hop, true);
  g = scrollGesture(g, 260, 2200, true);
  assert.equal(g.hop, false);
  g = scrollGesture(g, 140, 2700, true);
  assert.equal(g.hop, false);
  g = scrollGesture(g, 20, 4100, true);
  assert.equal(g.hop, false, "6 s cooldown between wheel hops");
  g = scrollGesture(g, 140, 8200, true);
  assert.equal(g.hop, true);
  g = scrollGesture(g, 500, 16200, false);
  assert.equal(g.hop, false);
  assert.equal(g.distance, 0);
});

test("bubble ends 12px above the hero CTA row", () => {
  // 375x667: the contact bubble (y 462–553) overlaps "Let's get in touch" (y 518).
  const bubble = { x: 133, y: 462, width: 230, height: 91 };
  const ctas = [
    { x: 24, y: 518, width: 173, height: 40 },
    { x: 209, y: 530, width: 129, height: 42 },
  ];
  const placed = bubbleClearance(bubble, ctas, 64);
  const bottom = bubble.y + bubble.height - placed.raise;
  assert.equal(placed.raise, 47);
  assert.ok(bottom <= 518 - 12);
  assert.ok(placed.cap <= bottom - 64 - 8);
  // Already clear: no lift.
  const clear = bubbleClearance({ x: 400, y: 80, width: 230, height: 150 }, [{ x: 24, y: 450, width: 160, height: 40 }], 64);
  assert.equal(clear.raise, 0);
  // A second pass must not stack the lift.
  const again = bubbleClearance(
    { x: bubble.x, y: bubble.y - placed.raise, width: bubble.width, height: bubble.height },
    ctas,
    64,
    placed.raise,
  );
  assert.equal(again.raise, placed.raise);
  // The hero entrance translates the CTAs down by 12px. Resting position is what counts.
  const shifted = bubbleClearance(bubble, ctas.map((cta) => ({ ...cta, y: cta.y + 12 })), 64);
  assert.equal(shifted.raise, placed.raise - 12);
});

test("a URL-bar resize does not reposition, and the keyboard lifts only while typing", () => {
  assert.equal(shouldReposition(375, 667, 375, 600), false);
  assert.equal(shouldReposition(375, 667, 667, 375), true);
  assert.equal(shouldReposition(375, 800, 375, 600), true);
  assert.equal(keyboardLift(800, 500, 0, false), 0);
  assert.equal(keyboardLift(800, 500, 20, true), 280);
  assert.equal(keyboardLift(800, 820, 0, true), 0);
  assert.equal(bubblePad({ viewportHeight: 390, navBottom: 64, footerHeight: 160, bubbleTop: 73, bubbleBottom: 390 }), 158);
  assert.equal(bubblePad({ viewportHeight: 844, navBottom: 64, footerHeight: 180, bubbleTop: 700, bubbleBottom: 844 }), 144);
  // The bubble starts above the footer and still covers it: pad the full lift, not just the overlap slice.
  assert.equal(bubblePad({ viewportHeight: 667, navBottom: 64, footerHeight: 220, bubbleTop: 380, bubbleBottom: 560 }), 287);
  assert.equal(bubblePad({ viewportHeight: 667, navBottom: 64, footerHeight: 220, bubbleTop: 40, bubbleBottom: 200 }), 0);
});

test("speech bubble stays beside the pet, flips once, and aims the tail", () => {
  const size = { width: 220, height: 140 };
  const viewport = { width: 390, height: 844, insetTop: 0, insetRight: 0, insetBottom: 0, insetLeft: 0 };
  const pet = { x: 300, y: 720, width: 56, height: 88 };
  const first = placeSpeechBubble({ pet, size, viewport });
  assert.equal(first.side, "bottom");
  const box = { x: first.x, y: first.y, width: size.width, height: size.height };
  const gap = pet.y - (box.y + box.height);
  assert.ok(gap >= 8 && gap <= 12, `gap ${gap}`);
  const tip = tailTip(box, first.side, first.tail);
  assert.ok(tailAimError(first.side, tip, pet) <= 15);
  let side = first.side;
  let flips = 0;
  for (let y = 720; y >= 40; y -= 8) {
    const next = placeSpeechBubble({
      pet: { ...pet, y },
      size,
      viewport,
      current: side,
    });
    if (next.side !== side) flips += 1;
    side = next.side;
    assert.ok(next.x >= 8 && next.y >= 8);
    assert.ok(next.x + size.width <= viewport.width - 8);
    assert.ok(next.y + size.height <= viewport.height - 8);
  }
  assert.equal(flips, 1);
  const parked = placeSpeechBubble({
    pet,
    size,
    viewport,
    ctas: [{ x: 24, y: 560, width: 340, height: 44 }],
    parkAbove: true,
  });
  assert.ok(parked.y + size.height <= 560 - 12, `parked bottom ${parked.y + size.height}`);
  assert.ok(tailAimError(parked.side, tailTip({ x: parked.x, y: parked.y, width: size.width, height: size.height }, parked.side, parked.tail), pet) <= 15);
  const wide = placeSpeechBubble({
    pet: { x: 1186, y: 592, width: 56, height: 88 },
    size: { width: 280, height: 171 },
    viewport: { width: 1280, height: 720, insetTop: 65 },
    ctas: [{ x: 80, y: 637, width: 160, height: 42 }],
    parkAbove: true,
  });
  assert.equal(wide.side, "bottom");
  assert.ok(wide.y + 171 <= 637 - 12, `wide bottom ${wide.y + 171}`);
});

test("a tall desktop form chooses an adjacent side instead of covering the pet", () => {
  const size = { width: 360, height: 515 };
  for (const pet of [
    { x: 1128, y: 672, width: 69, height: 108 },
    { x: 24, y: 72, width: 69, height: 108 },
    { x: 1128, y: 72, width: 69, height: 108 },
    { x: 24, y: 672, width: 69, height: 108 },
  ]) {
    const placed = placeSpeechBubble({ pet, size, viewport: { width: 1280, height: 800 } });
    const gap = Math.hypot(Math.max(0, placed.x - pet.x - pet.width, pet.x - placed.x - size.width), Math.max(0, placed.y - pet.y - pet.height, pet.y - placed.y - size.height));
    assert.equal(gap, 10);
    assert.ok(placed.x >= 12 && placed.y >= 12 && placed.x + size.width <= 1268 && placed.y + size.height <= 788);
    assert.ok(tailAimError(placed.side, tailTip({ ...placed, ...size }, placed.side, placed.tail), pet) <= 15);
  }
});

test("spontaneous speech prefers a clear adjacent side when a CTA blocks the first choice", () => {
  const pet = { x: 300, y: 500, width: 56, height: 88 };
  const placed = placeSpeechBubble({ pet, size: { width: 280, height: 160 }, viewport: { width: 800, height: 800 }, ctas: [{ x: 180, y: 340, width: 260, height: 100 }] });
  assert.equal(placed.side, "left");
  assert.equal(placed.x, pet.x + pet.width + 10);
});

test("tail side flips once per sweep and ignores a wiggle", () => {
  const viewport = { width: 1440, height: 900 };
  const pet = { x: 700, y: 40, width: 56, height: 88 };
  let choice = chooseTailSide(pet, viewport, null);
  let side = choice.side;
  let flips = 0;
  let crossed = 40;
  const order = [side];
  for (let y = 40; y <= 760; y += 4) {
    choice = chooseTailSide({ ...pet, y }, viewport, side, 1000, undefined, choice.anchor);
    if (choice.side !== side) {
      flips += 1;
      crossed = y;
      assert.equal(order.includes(choice.side), false);
      order.push(choice.side);
    }
    side = choice.side;
  }
  assert.ok(flips >= 1 && flips <= 2, `flips ${flips}`);
  const home = { x: pet.x + pet.width / 2, y: crossed + pet.height / 2 };
  for (const delta of [-10, -3, 3, 10, -10]) {
    const next = chooseTailSide({ ...pet, y: crossed + delta }, viewport, side, 1000, undefined, home);
    assert.equal(next.side, side, `wiggle ${delta}`);
  }
  const open = { width: 1440, height: 900 };
  const mid = { x: 400, y: 400, width: 56, height: 88 };
  const bubble = { width: 280, height: 160 };
  const away = { x: mid.x + mid.width / 2 - 48, y: mid.y + mid.height / 2 };
  assert.equal(chooseTailSide(mid, open, "right", 50, bubble, away).side, "right");
  assert.equal(chooseTailSide(mid, open, "right", 200, bubble, away).side, "left");
});

test("only documented animation cells and timings", () => {
  assert.deepEqual(cycles.idle.times, [280, 110, 110, 140, 140, 320]);
  assert.equal(cycles.hopping.row, 4);
  assert.equal(cycles.hopping.times.length, 5);
  assert.equal(cycles.submitting.row, 7);
  assert.equal(cycles.error.row, 5);
  assert.equal(cycles.left.row, 2);
  assert.equal(cycles.right.row, 1);
  assert.deepEqual(cycles.left.times, [120, 120, 120, 120, 120, 120, 120, 220]);
  assert.deepEqual(cycles.left.times, cycles.right.times);
  for (const cycle of Object.values(cycles)) {
    assert.ok(cycle.times.length <= 8);
    assert.ok(cycle.times.every((time) => time > 0));
  }
});

test("pinch zoom anchors the fixed corner; scale 1 adds no offset", () => {
  const layout = { layoutWidth: 390, layoutHeight: 844, side: "right", edge: "bottom" };
  assert.equal(
    visualViewportAnchor({ scale: 1, offsetLeft: 0, offsetTop: 12, width: 390, height: 700, ...layout }),
    null,
  );
  assert.equal(
    visualViewportAnchor({ scale: 0.8, offsetLeft: 0, offsetTop: 0, width: 400, height: 900, ...layout }),
    null,
  );
  // Zoomed into the top-left: the layout's bottom-right is off screen.
  assert.deepEqual(
    visualViewportAnchor({ scale: 2, offsetLeft: 0, offsetTop: 0, width: 195, height: 422, ...layout }),
    { x: -195, y: -422, scale: 0.5, origin: "right bottom" },
  );
  // Panned onto the layout corner: no translation, but he still counter-scales.
  assert.deepEqual(
    visualViewportAnchor({ scale: 2, offsetLeft: 195, offsetTop: 422, width: 195, height: 422, ...layout }),
    { x: 0, y: 0, scale: 0.5, origin: "right bottom" },
  );
  assert.deepEqual(
    visualViewportAnchor({
      scale: 2,
      offsetLeft: 40,
      offsetTop: 80,
      width: 195,
      height: 422,
      layoutWidth: 390,
      layoutHeight: 844,
      side: "left",
      edge: "top",
    }),
    { x: 40, y: 80, scale: 0.5, origin: "left top" },
  );
});
