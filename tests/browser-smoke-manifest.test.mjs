import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { shards } from "../scripts/run-e2e-smoke.mjs";

// These specs already live outside PR smoke. Classifying them here records
// current coverage; it does not authorize selective runs or remove tests.
const existingNonSmoke = [
  "blob-defer",
  "hero-lcp",
  "mini-dotan-assets",
  "mini-dotan-loading",
  "mini-dotan",
];

test("every browser spec is assigned exactly once or explicitly outside smoke", () => {
  assert.equal(shards.length, 4);
  assert.ok(shards.every((shard) => shard.length > 0));
  const assigned = [...shards.flat(), ...existingNonSmoke];
  const actual = readdirSync(new URL("../e2e/", import.meta.url))
    .filter((name) => name.endsWith(".spec.mjs"))
    .map((name) => name.slice(0, -".spec.mjs".length));
  assert.equal(new Set(assigned).size, assigned.length, "duplicate suite assignment");
  assert.deepEqual(assigned.sort(), actual.sort(), "update the smoke or non-smoke assignment for every spec");
});
