import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

export const inventory = [
 "seo","analytics-loading","consent","bubble-scroll","bubble-tail","bubble-rest","popup-no-move","room",
 "room-interact","room-station-interact","arcade-select","station-arcade-coins","room-whiteboard","room-disco",
 "mode-glass","room-rubik-overlay","room-rubik-magic",
].map(name => "e2e/" + name + ".spec.mjs");
export const plan = [
 ["room-interact"],
 ["room","popup-no-move","station-arcade-coins","room-rubik-overlay","bubble-tail"],
 ["room-whiteboard","arcade-select","room-rubik-magic","bubble-scroll","bubble-rest"],
 ["room-station-interact","mode-glass","room-disco","consent","seo","analytics-loading"],
].map(bucket => bucket.map(name => "e2e/" + name + ".spec.mjs"));

export function validate(groups = plan, expected = inventory) {
 assert(groups.length === 4 && groups.every(bucket => bucket.length), "Expected four nonempty shards");
 assert(new Set(expected).size === expected.length, "Duplicate in smoke inventory");
 assert.deepEqual(groups.flat().sort(), [...expected].sort(), "Shard plan must assign every smoke spec exactly once");
}

export function select(raw = "", groups = plan) {
 validate(groups);
 // NODE_OPTIONS uses spaces and double quotes; leave unconsumed token spelling untouched.
 const tokens = raw.match(/(?:[^\s"]|"(?:\\.|[^"\\])*")+/g) ?? [];
 const clean = token => token.replace(/"/g, "");
 const indices = tokens.map((token,i) => /^--test[-_]shard(?:=|$)/.test(clean(token)) ? i : -1).filter(i => i >= 0);
 if (!indices.length) return { files: inventory, options: raw };
 assert.equal(indices.length, 1, "Multiple test shard selections");
 const index = indices[0];
 const flag = clean(tokens[index]);
 const inline = flag.includes("=");
 const value = inline ? flag.slice(flag.indexOf("=") + 1) : clean(tokens[index+1] ?? "");
 const match = /^([1-4])\/4$/.exec(value);
 assert(match, "Unknown smoke shard plan: " + value);
 tokens.splice(index,inline ? 1 : 2);
 return { files: groups[Number(match[1]) - 1], options: tokens.join(" ") };
}

export function run(files, options, args = process.argv.slice(2)) {
 const child = spawn(process.execPath, ["--test","--test-concurrency=1",...files,...args], {
  stdio: "inherit", env: { ...process.env, NODE_OPTIONS: options },
 });
 const signals = ["SIGINT","SIGTERM"];
 const handlers = new Map(signals.map(signal => [signal, () => child.kill(signal)]));
 for (const [signal,handler] of handlers) process.on(signal,handler);
 const cleanup = () => { for (const [signal,handler] of handlers) process.off(signal,handler); };
 child.once("error", error => { cleanup(); console.error(error); process.exitCode = 1; });
 child.once("exit", (code,signal) => {
  cleanup();
  if (signal) process.kill(process.pid,signal);
  else process.exitCode = code ?? 1;
 });
 return child;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 const {files,options} = select(process.env.NODE_OPTIONS);
 run(files,options);
}
