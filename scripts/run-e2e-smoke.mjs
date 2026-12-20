import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Explicit file assignments avoid Node's count-based sharding putting several
// expensive WebGL specs on the same runner. Shared CI still runs every shard.
export const shards = [
  ["room-physics", "arcade-select", "mode-glass", "analytics-loading", "seo"],
  ["room-navigation", "room-whiteboard", "consent"],
  ["room-desk", "room"],
  ["room-arcade", "bubble-scroll", "bubble-tail", "bubble-rest", "popup-no-move"],
];
const specPath = (name) => "e2e/" + name + ".spec.mjs";
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  let files = shards.flat();
  if (args.length) {
    const [flag, index] = args;
    if (args.length !== 2 || flag !== "--shard" || !/^[1-4]$/.test(index)) {
      console.error("Usage: node scripts/run-e2e-smoke.mjs [--shard 1|2|3|4]");
      process.exit(2);
    }
    files = shards[Number(index) - 1];
  }
  const paths = files.map(specPath);
  console.log("Browser specs:", paths.join(", "));
  const result = spawnSync(process.execPath, ["--test", "--test-concurrency=1", "--test-reporter=tap", ...paths], { stdio: "inherit" });
  if (result.error) console.error(result.error.message);
  process.exitCode = result.status ?? 1;
}
