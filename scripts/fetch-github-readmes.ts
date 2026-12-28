/**
 * Build-time README snapshots from GitHub's official public Contents API.
 * Fixed own-repo allowlist; no credentials, proxy, or browser GitHub requests.
 * A transient network failure retains the last committed snapshot.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fetchReadme, readmeRepos, type ReadmeSnapshot } from "../lib/githubReadme.ts";
export { fetchReadme, maxReadmeBytes, readmeRepos } from "../lib/githubReadme.ts";
export type { ReadmeSnapshot } from "../lib/githubReadme.ts";
type Index = Record<string, ReadmeSnapshot>;

async function refresh() {
  const out = fileURLToPath(new URL("../content/github-readmes.json", import.meta.url));
  const stored = JSON.parse(await readFile(out, "utf8")) as Index;
  const next: Index = {};
  const responses = await Promise.all(readmeRepos.map((repo) => fetchReadme(repo)));
  readmeRepos.forEach((repo, i) => {
    const key = repo.toLowerCase();
    const readme = responses[i];
    const previous = stored[key];
    if (readme && (!previous || readme.markdown !== previous.markdown || readme.truncated !== previous.truncated)) next[key] = readme;
    else if (previous) next[key] = previous;
  });
  if (JSON.stringify(next) !== JSON.stringify(stored)) await writeFile(out, JSON.stringify(next, null, 2) + "\n");
  console.log(`fetch-github-readmes: ${responses.filter(Boolean).length} fetched, ${Object.keys(next).length} available`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.env.SKIP_GITHUB_FETCH === "1") console.log("SKIP_GITHUB_FETCH=1, keeping the committed README snapshots");
  else refresh().catch(() => console.warn("fetch-github-readmes: keeping the committed README snapshots"));
}
