import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { inventory, plan, select, validate } from "./run-e2e-smoke.mjs";

test("the serial smoke plan includes each existing smoke spec exactly once", () => {
  validate();
  assert.equal(inventory.length, 17);
  assert.ok(inventory.every(path => existsSync(new URL("../" + path, import.meta.url))));
  assert.deepEqual(select().files, inventory);
  for (let shard = 1; shard <= 4; shard++) {
    assert.deepEqual(select("--test-shard=" + shard + "/4").files, plan[shard - 1]);
  }
});
test("unknown, incomplete and duplicate plans fail closed", () => {
  for (const env of ["--test-shard=5/4", "--test-shard=1/3", "--test-shard", "--test-shard=1/4 --test-shard=2/4"]) {
    assert.throws(() => select(env));
  }
  assert.throws(() => validate([plan[0], plan[1], plan[2], plan[2]]));
  assert.throws(() => validate([plan[0], plan[1], plan[2], []]));
});
test("runner leaves unrelated options intact, including quoted values", () => {
  const raw = '--test-reporter=tap  --require="/a b.cjs"';
  assert.equal(select(raw).options, raw);
  assert.equal(select('--test-reporter=tap --test-shard 2/4 --require="/a b.cjs"').options,
    '--test-reporter=tap --require="/a b.cjs"');
});
