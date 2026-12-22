import { test } from "node:test";
import assert from "node:assert/strict";
import { initialTravel, roomTravel } from "../components/room/room-travel";

test("room reaches overview, previews, opens, and returns", () => {
  const overview = roomTravel(initialTravel, { type: "arrive", generation: 0 });
  assert.equal(overview.phase, "overview");
  const entering = roomTravel(overview, { type: "go", target: "computer", open: false });
  assert.equal(entering.phase, "entering");
  const preview = roomTravel(entering, { type: "arrive", generation: entering.generation });
  assert.equal(preview.phase, "station");
  assert.equal(preview.open, false);
  const opened = roomTravel(preview, { type: "go", target: "computer", open: true });
  assert.equal(opened.phase, "station");
  assert.equal(opened.open, true);
  assert.equal(opened.generation, entering.generation);
  const goingBack = roomTravel(opened, { type: "go", target: null, open: false });
  assert.equal(goingBack.phase, "exiting");
  assert.equal(goingBack.open, false);
  assert.equal(roomTravel(goingBack, { type: "arrive", generation: goingBack.generation }).phase, "overview");
});

test("obsolete arrivals cannot reopen panels when users switch stations quickly", () => {
  const enter = roomTravel(initialTravel, { type: "go", target: "arcade", open: true });
  const back = roomTravel(enter, { type: "go", target: null, open: false });
  const again = roomTravel(back, { type: "go", target: "arcade", open: true });
  assert.notEqual(again.generation, enter.generation);
  assert.equal(roomTravel(again, { type: "arrive", generation: enter.generation }), again);
  assert.equal(roomTravel(again, { type: "arrive", generation: back.generation }), again);
  assert.equal(roomTravel(again, { type: "arrive", generation: again.generation }).phase, "station");
});


test("repeated Overview navigation generates a fresh arrival without entering a station", () => {
  const overview = roomTravel(initialTravel, { type: "arrive", generation: 0 });
  const recenter = roomTravel(overview, { type: "go", target: null, open: false });
  assert.equal(recenter.generation, overview.generation + 1);
  assert.equal(recenter.phase, "exiting");
  assert.equal(recenter.target, null);
  assert.equal(roomTravel(recenter, { type: "arrive", generation: overview.generation }), recenter);
  const again = roomTravel(recenter, { type: "go", target: null, open: false });
  assert.equal(roomTravel(again, { type: "arrive", generation: recenter.generation }), again);
  assert.equal(roomTravel(again, { type: "arrive", generation: again.generation }).phase, "overview");
});
