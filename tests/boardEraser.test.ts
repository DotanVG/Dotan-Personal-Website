import test from "node:test";
import assert from "node:assert/strict";
import { eraseBoardInk } from "../components/room/boardEraser";
import type { BoardStroke } from "../components/room/roomStore";

test("erase a gap in one face and preserve differently colored and hidden strokes", () => {
  const on: BoardStroke = { face: "front", ink: "red", points: [[0, 30], [100, 30]] };
  const off: BoardStroke = { ...on, face: "detail:education" };
  const spared: BoardStroke = { ...on, ink: "blue", points: [[50,90]] };
  assert.deepEqual(eraseBoardInk([on, off, spared], "front", [50, 30]).map(s => ({...s, points:s.points.map(p=>p.map(Math.round))})), [
    {...on, points: [[0,30],[29,30]]}, {...on, points:[[71,30],[100,30]]}, off, spared,
  ]);
  const strokes = [on, off];
  assert.equal(eraseBoardInk(strokes, "blank", [50,30]), strokes);
  assert.deepEqual(eraseBoardInk([spared,off], "front", [50,90]), [off]);
});