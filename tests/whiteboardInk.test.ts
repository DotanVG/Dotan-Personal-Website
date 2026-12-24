import { test } from "node:test";
import assert from "node:assert/strict";
import { clipBoardSegment, onBoard } from "../components/room/whiteboardInk";
import { BOARD_ART_WIDTH as W, BOARD_ART_HEIGHT as H } from "../components/room/whiteboardContent";

test("ink ends and starts at physical edges without dragging an old segment across the board", () => {
  assert.deepEqual(clipBoardSegment([25, 110], [-25, 110]), [[25,110],[0,110]]);
  assert.equal(clipBoardSegment([-25, 110], [-25, 470]), null);
  assert.deepEqual(clipBoardSegment([-25, 470], [55, 470]), [[0,470],[55,470]]);
  assert.deepEqual(clipBoardSegment([W + 20, 100], [W - 20, 100]), [[W,100],[W - 20,100]]);
  assert.deepEqual(clipBoardSegment([200, -20], [200, 25]), [[200,0],[200,25]]);
  assert.deepEqual(clipBoardSegment([200, H - 20], [200, H + 20]), [[200,H - 20],[200,H]]);
  assert.equal(onBoard([-0.1,0]), false);
  assert.equal(onBoard([W,H]), true);
});
