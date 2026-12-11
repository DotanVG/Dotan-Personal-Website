import { test } from "node:test";
import assert from "node:assert/strict";
import snapshots from "@/content/github-readmes.json" with { type: "json" };
import { fetchReadme, maxReadmeBytes, readmeRepos } from "./fetch-github-readmes";

test("README downloader makes a fixed public GitHub REST request without redirects or credentials", async () => {
  const source = "# Project\n\nReal, public README.";
  let calls = 0;
  const fetcher: typeof fetch = async (url, init) => {
    calls++;
    assert.equal(url, "https://api.github.com/repos/DotanVG/Count-Dawn/readme");
    assert.equal(init?.method, "GET");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.credentials, "omit");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("accept"), "application/vnd.github.raw+json");
    assert.equal(headers.has("authorization"), false);
    return new Response(source);
  };
  assert.equal(await fetchReadme("https://attacker.invalid/anything", fetcher), null);
  assert.equal(await fetchReadme("../foreign-project", fetcher), null);
  assert.equal(await fetchReadme("Not-Allowlisted", fetcher), null);
  const result = await fetchReadme("Count-Dawn", fetcher);
  assert.equal(result?.markdown, source);
  assert.equal(result?.truncated, false);
  assert.equal(calls, 1);
});

test("README downloader truncates at a fixed byte bound without a broken UTF-8 character", async () => {
  const raw = "a".repeat(maxReadmeBytes - 1) + "🚀tail";
  const result = await fetchReadme("Count-Dawn", async () => new Response(raw));
  assert.equal(result?.markdown.length, maxReadmeBytes - 1);
  assert.equal(result?.truncated, true);
  assert.equal(await fetchReadme("Count-Dawn", async () => new Response(null, { status: 404 })), null);
});

test("fallback README snapshots contain only explicitly allowed repositories", () => {
  assert.ok(Object.keys(snapshots).length >= 6);
  for (const [repo, value] of Object.entries(snapshots)) {
    assert.ok(readmeRepos.some((r) => r.toLowerCase() === repo));
    assert.ok(value.markdown.length > 0);
    assert.ok(Buffer.byteLength(value.markdown) <= maxReadmeBytes);
  }
});
