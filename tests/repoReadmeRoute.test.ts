import { strict as assert } from "node:assert";
import { test } from "node:test";
import { GET } from "../app/api/repo-readme/route";

const request = (repo: string) => new Request("https://example.test/api/repo-readme?repo=" + encodeURIComponent(repo));

test("route rejects unknown repos, bounds allowed fetches and coalesces callers", async (t) => {
  const spy = t.mock.method(globalThis, "fetch", async () => new Response("# Updated"));
  assert.equal((await GET(request("https://example.test/foo"))).status, 404);
  assert.equal(spy.mock.calls.length, 0);
  const results = await Promise.all([GET(request("beatempie-phaser")), GET(request("beatempie-phaser"))]);
  assert.equal(spy.mock.calls.length, 1);
  assert.equal((await results[0].json()).markdown, "# Updated");
  assert.equal((await results[1].json()).markdown, "# Updated");
});

test("failed and empty upstream output stays eligible for bundled fallback", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("Count-Dawn")) throw new Error("network or redirect");
    return new Response(" ");
  });
  assert.equal(await (await GET(request("count-dawn"))).json(), null);
  assert.equal(await (await GET(request("orbital-breach"))).json(), null);
});
test("allowlisted repo recovers from empty upstream response after failure TTL", async (t) => {
  const responses = [new Response(""), new Response("# Dotkemon public README")];
  const fetched: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    fetched.push(url);
    return responses.shift();
  });
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  assert.equal(await (await GET(request("super-dotkemon-smash"))).json(), null);
  now += 31_000;
  assert.equal((await (await GET(request("super-dotkemon-smash"))).json()).markdown, "# Dotkemon public README");
  assert.equal(fetched.length, 2);
  assert.ok(fetched.every((url) => url === "https://api.github.com/repos/DotanVG/Super-Dotkemon-Smash/readme"));
});
