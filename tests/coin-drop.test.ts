import { test } from "node:test";
import assert from "node:assert/strict";
import { COIN_LIMIT, CoinDrop, MOUTH } from "../components/room/coinDrop";

for (const reduced of [false, true]) {
  test(`coin return queues exactly 1 + 1 + 553 and sleeps (reduced=${reduced})`, () => {
    const drop = new CoinDrop();
    const noop = () => {};
    let hits = 0;
    for (const amount of [1, 1, 553]) {
      assert.equal(drop.press(), amount);
      assert.equal(drop.pending, amount);
      drop.advance(1 / 60, reduced, noop);
      assert.ok(drop.coins.at(-1)!.y > MOUTH.y - 0.01);
      for (let frame = 0; frame < 300; frame++) {
        if (amount === 553 && frame % 4 === 0) assert.equal(drop.press(), 0);
        hits += drop.advance(1 / 60, reduced, noop);
        assert.ok(drop.pending >= 0 && drop.coins.length <= COIN_LIMIT);
        assert.ok(drop.active.size < 120);
      }
      assert.equal(drop.pending, 0);
      assert.equal(drop.active.size, 0);
      assert.equal(drop.coins.length, hits);
    }
    assert.equal(hits, 555);
    assert.ok(drop.coins.every(c => c.y > 0 && c.y < 0.12 && c.z >= 0.32 && c.tilt === 0));
    assert.equal(drop.press(), 0);
    drop.advance(100, reduced, () => assert.fail("woke a settled coin"));
  });
}

test("rapid presses reserve stock immediately, pause cannot flush the queue", () => {
  const drop = new CoinDrop();
  assert.deepEqual(Array.from({ length: 5 }, () => drop.press()), [1, 1, 553, 0, 0]);
  for (const dt of [-1, NaN, Infinity, 0]) drop.advance(dt, false, () => assert.fail());
  assert.equal(drop.pending, 555);
  drop.advance(900, false, () => {});
  assert.ok(drop.pending >= 537 && drop.pending < 555);
});

test("visible bulk pour catches up under sparse frames without skipping physics", () => {
  const drop = new CoinDrop();
  let impacts = 0;
  for (let i = 0; i < 2; i++) {
    assert.equal(drop.press(), 1);
    for (let n = 0; n < 60; n++) impacts += drop.advance(1 / 60, false, () => {});
  }
  assert.equal(drop.press(), 553);
  // A visibility transition is capped at the conservative .10s rate.
  impacts += drop.advance(0.85, false, () => {}, undefined, true);
  assert.ok(drop.coins.length > 2 && drop.coins.length <= 19);
  let frames = 1;
  while ((drop.pending || drop.active.size) && frames < 20) {
    impacts += drop.advance(0.85, false, () => {});
    assert.ok(drop.active.size < 120);
    assert.equal(drop.press(), 0);
    frames++;
  }
  assert.ok(frames > 10 && frames * 850 < 15_000, String(frames));
  assert.equal(impacts, 555);
  assert.equal(drop.pending, 0);
  assert.equal(drop.active.size, 0);
  assert.ok(drop.coins.every(c => c.y > 0 && c.y < 0.12 && c.z >= 0.32 && c.tilt === 0));
});

test("station travel keeps the spill and explicit room reset clears it", async () => {
  const { useRoom } = await import("../components/room/roomStore");
  const { initialTravel, roomTravel } = await import("../components/room/room-travel");
  const { coins, setChanged, reset } = useRoom.getState();
  coins.press();
  setChanged("coins", true);
  const arcade = roomTravel(initialTravel, { type: "go", target: "arcade", open: true });
  const lower = roomTravel(arcade, { type: "cabinet", lower: true });
  const back = roomTravel(lower, { type: "cabinet", lower: false });
  assert.equal(roomTravel(back, { type: "arrive", generation: lower.generation }), back);
  assert.equal(useRoom.getState().coins.pending, 1);
  reset();
  assert.equal(useRoom.getState().coins.pending, 0);
  assert.equal(useRoom.getState().changed.coins, undefined);
  assert.equal(useRoom.getState().coins.press(), 1);
});
