import assert from "node:assert/strict";
import { test } from "node:test";
import { formatReport, plan } from "./browser-ci-impact.mjs";

const full = ["smoke", "clean", "mode", "room", "stations", "privacy-seo"];
test("a Mini Dotan change includes mode and consent dependencies", () =>
  assert.deepEqual(plan(["components/clean/MiniDotan.tsx"]).groups, ["smoke", "clean", "mode", "privacy-seo"]));
test("disco audio has a narrow recommendation", () =>
  assert.deepEqual(plan(["components/room/DiscoParty.tsx"]).groups, ["smoke", "room"]));
test("arcade code depends on room integration", () =>
  assert.deepEqual(plan(["components/room/arcadeInput.ts"]).groups, ["smoke", "room", "stations"]));
test("unions groups across changed paths and always recommends smoke", () =>
  assert.deepEqual(plan(["components/room/DiscoParty.tsx", "app/sitemap.ts"]).groups, ["smoke", "room", "privacy-seo"]));
test("common, unclassified, and missing inputs always recommend full coverage", () => {
  for (const paths of [[], ["app/globals.css"], ["e2e/lib.mjs"], ["package-lock.json"], ["components/room/NotMapped.tsx"], ["components/room/arcadeInput.ts", "unknown"]])
    assert.deepEqual(plan(paths).groups, full);
});

test("room audio also selects the shared glass mode tests", () =>
  assert.deepEqual(plan(["components/room/RoomAudio.tsx"]).groups, ["smoke", "mode", "room"]));
test("game catalog also selects iframe and consent coverage", () =>
  assert.deepEqual(plan(["components/room/games.ts"]).groups, ["smoke", "room", "stations", "privacy-seo"]));
test("report caps the path list and prioritizes safe-rendered fallback details", () => {
  const ordinary = Array.from({ length: 11 }, (_, i) => "unmapped" + i);
  const oddPath = "file\n<unsafe>::warning::";
  const report = formatReport(plan([oddPath, ...ordinary, "components/room/games.ts"]));
  assert.match(report, /file\\n\\u003cunsafe\\u003e/);
  assert.doesNotMatch(report, /<unsafe>|::warning::|games\.ts/);
  assert.match(report, /3 more changed paths not displayed/);
});