import assert from "node:assert/strict";
import test from "node:test";
import {
  appendRubikMove, initialRubikMoves, inverseRubikMoves, isRubikSolved,
  rubikCubies, rubikSwipeMove, type RubikMove, type RubikVector,
} from "../components/room/rubik";

test("legal scramble has all 26 visible cubies, unique positions and 54 outward stickers", () => {
  const moves = initialRubikMoves(), cubies = rubikCubies(moves);
  assert.equal(cubies.length, 26);
  assert.equal(new Set(cubies.map(c => c.position.join(","))).size, 26);
  const stickers = cubies.flatMap(c => c.stickers);
  assert.equal(stickers.length, 54);
  for (const color of new Set(stickers.map(s => s.color))) assert.equal(stickers.filter(s => s.color === color).length, 9);
  for (const c of cubies) for (const s of c.stickers) assert.equal(s.normal.reduce((a, n, i) => a + n * c.position[i], 0), 1);
  assert.equal(isRubikSolved(moves), false);
});

test("inverse history and four repeated quarter-turns restore exact cubies", () => {
  const moves = initialRubikMoves();
  assert.deepEqual(rubikCubies([...moves, ...inverseRubikMoves(moves)]), rubikCubies([]));
  assert.equal(isRubikSolved([...moves, ...inverseRubikMoves(moves)]), true);
  for (const axis of ["x", "y", "z"] as const) for (const layer of [-1, 0, 1] as const) {
    const m: RubikMove = { axis, layer, direction: 1 };
    assert.deepEqual(rubikCubies([m, m, m, m]), rubikCubies([]));
    assert.deepEqual(appendRubikMove([m], { ...m, direction: -1 }), []);
  }
});

test("an individual legal layer turn moves only that row or column", () => {
  const before = rubikCubies([]), after = rubikCubies([{ axis: "y", layer: 0, direction: 1 }]);
  for (const c of before) {
    const actual = after.find(x => x.id === c.id);
    if (c.position[1] !== 0) assert.deepEqual(actual, c);
    else assert.notDeepEqual(actual, c);
  }
});

test("front-facing swipes select row/column from initial direction and touched position", () => {
  const position: RubikVector = [1, -1, 1], normal: RubikVector = [0, 0, 1];
  assert.deepEqual(rubikSwipeMove(position, normal, 75, 0, { pitch: 0, yaw: 0 }), { axis: "y", layer: -1, direction: 1 });
  assert.deepEqual(rubikSwipeMove(position, normal, -75, 0, { pitch: 0, yaw: 0 }), { axis: "y", layer: -1, direction: -1 });
  assert.deepEqual(rubikSwipeMove(position, normal, 0, 75, { pitch: 0, yaw: 0 }), { axis: "x", layer: 1, direction: 1 });
  assert.equal(rubikSwipeMove(position, normal, 2, 2, { pitch: 0, yaw: 0 }), null);
});

test("orbit projection keeps visible side-face row and column turns legal", () => {
  const move = rubikSwipeMove([1, 0, 1], [1, 0, 0], 64, 2, { pitch: -25, yaw: -32 });
  assert.ok(move);
  assert.notEqual(move.axis, "x");
  assert.ok([-1, 0, 1].includes(move.layer));
  assert.ok([-1, 1].includes(move.direction));
});