import assert from "node:assert/strict";
import test from "node:test";
import { roomCabinetActions, roomFrameOrigins, roomPlayerUrl, roomPublicUrls } from "../content/room-embed";
import { POSEIDON_STAGE_PARENT, POSEIDON_STAGE_PLAYER, poseidonStageCspEnabled, poseidonStageOptIn } from "../content/poseidon-stage";

test("Poseidon preview requires explicit staging build, exact parent, and opt-in query", () => {
  const search = "?mode=explore&arcade-preview=poseidon";
  assert.equal(poseidonStageCspEnabled("preview", "staging", "1"), true);
  for (const env of ["production", "development", undefined]) assert.equal(poseidonStageCspEnabled(env, "staging", "1"), false);
  assert.equal(poseidonStageCspEnabled("preview", "staging", undefined), false);
  assert.equal(poseidonStageOptIn({ origin: POSEIDON_STAGE_PARENT, search }, true), true);
  assert.equal(poseidonStageOptIn({ origin: POSEIDON_STAGE_PARENT, search }, false), false);
  assert.equal(poseidonStageOptIn({ origin: POSEIDON_STAGE_PARENT, search: "?mode=explore" }, true), false);
  for (const origin of ["https://dotanv.vercel.app", POSEIDON_STAGE_PARENT + ".example.com", POSEIDON_STAGE_PLAYER]) {
    assert.equal(poseidonStageOptIn({ origin, search }, true), false);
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
  assert.deepEqual(roomCabinetActions(POSEIDON_STAGE_PLAYER), ["Start / Z", "Charge / X", ""]);
});
