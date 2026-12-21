import assert from "node:assert/strict";
import test from "node:test";
import { roomCabinetActions, roomCabinetWireButtons, roomFrameOrigins, roomPlayerUrl, roomPublicUrls } from "../content/room-embed";
import { roomDeskProjects, roomPickerGames } from "../components/room/games";
import { ORBITAL_ROOM_PLAYER, POSEIDON_STAGE_PARENT, POSEIDON_STAGE_PLAYER, WHACK_GODOT_PLAYER, poseidonStageCspEnabled, poseidonStageRoster } from "../content/poseidon-stage";

test("Poseidon preview requires explicit staging build, exact parent, and stable canonical origin", () => {
  assert.equal(poseidonStageCspEnabled("preview", "staging", "1"), true);
  for (const env of ["production", "development", undefined]) assert.equal(poseidonStageCspEnabled(env, "staging", "1"), false);
  assert.equal(poseidonStageCspEnabled("preview", "staging", undefined), false);
  assert.equal(poseidonStageRoster({ origin: POSEIDON_STAGE_PARENT }, true), true);
  assert.equal(poseidonStageRoster({ origin: POSEIDON_STAGE_PARENT }, false), false);
  for (const origin of ["https://dotanv.vercel.app", POSEIDON_STAGE_PARENT + ".example.com", POSEIDON_STAGE_PLAYER]) {
    assert.equal(poseidonStageRoster({ origin }, true), false);
  }
});

test("Poseidon player is distinct from the normal roster and uses the exact cabinet target", () => {
  assert.equal(new URL(POSEIDON_STAGE_PLAYER).origin === POSEIDON_STAGE_PARENT, false);
  assert.equal(roomPublicUrls.some((url) => url as string === POSEIDON_STAGE_PLAYER), false);
  const origin = new URL(POSEIDON_STAGE_PLAYER).origin;
  assert.equal(roomFrameOrigins("production", true).includes(origin), false);
  assert.equal(roomFrameOrigins("preview", false).includes(origin), false);
  assert.equal(roomFrameOrigins("preview", true).includes(origin), true);
  assert.equal(poseidonStageCspEnabled("preview", "other-branch", "1"), false);
  assert.equal(roomPlayerUrl(POSEIDON_STAGE_PLAYER), POSEIDON_STAGE_PLAYER);
  assert.equal(roomCabinetActions(POSEIDON_STAGE_PLAYER)?.filter(Boolean).length, 4);
  for (const env of ["production", "development"]) assert.ok(!roomFrameOrigins(env, true).includes(new URL(WHACK_GODOT_PLAYER).origin));
  assert.ok(roomFrameOrigins("preview", true).includes(new URL(WHACK_GODOT_PLAYER).origin));
});

test("review-only roster keeps four slots and moves Orbital exclusively into the computer", () => {
  const normalArcade = roomPickerGames(false);
  const reviewArcade = roomPickerGames(true);
  assert.equal(normalArcade.length, 4);
  assert.equal(reviewArcade.length, 4);
  assert.equal(normalArcade[2].url, ORBITAL_ROOM_PLAYER);
  assert.equal(reviewArcade[2].url, POSEIDON_STAGE_PLAYER);
  assert.equal(reviewArcade[2].image?.src, "/projects/poseidon-arcade-cover.webp");
  assert.equal(reviewArcade[2].image!.width / reviewArcade[2].image!.height, 16 / 9);
  assert.equal(roomDeskProjects(true).filter(({ url }) => url === WHACK_GODOT_PLAYER).length, 1);
  assert.ok(!roomDeskProjects(false).some(({ url }) => url === WHACK_GODOT_PLAYER));
  assert.deepEqual(reviewArcade.map((item, i) => i === 2 ? normalArcade[i] : item), normalArcade);
  assert.equal(roomDeskProjects(false).some(({ url }) => url === ORBITAL_ROOM_PLAYER), false);
  assert.equal(roomDeskProjects(true).filter(({ url }) => url === ORBITAL_ROOM_PLAYER).length, 1);
  assert.equal(roomDeskProjects(true).some(({ url }) => url === POSEIDON_STAGE_PLAYER), false);
});

test("four cabinet actions preserve physical feedback and pass held aliases to their games", () => {
  assert.deepEqual([1, 2, 4, 8].map((bit) => roomCabinetWireButtons(POSEIDON_STAGE_PLAYER, bit)), [1, 2, 4, 8]);
  for (const game of ["https://count-dawn.vercel.app/", "https://beat-em-pie.vercel.app/"]) {
    assert.equal(roomCabinetActions(game)?.filter(Boolean).length, 4);
    assert.deepEqual([1, 2, 4, 8].map((bit) => roomCabinetWireButtons(game, bit)), [1, 2, 4, 1]);
    assert.deepEqual([9, 8, 0].map((mask) => roomCabinetWireButtons(game, mask)), [1, 1, 0]);
  }
  assert.equal(roomCabinetActions("https://dotkemon.vercel.app/"), undefined, "do not pretend an iframe without an input bridge is controlled");
});
