/**
 * Build-time README snapshots from GitHub's official public Contents API.
 * Fixed own-repo allowlist; no credentials, proxy, or browser GitHub requests.
 * A transient network failure retains the last committed snapshot.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OWNER = "DotanVG";
export const readmeRepos = [
  "BeatEmPie-Phaser",
  "Count-Dawn",
  "Dotan-Personal-Website",
  "KalMagMixer",
  "Orbital-Breach",
  "react-node-url-metadata-fetcher",
  "Super-Dotkemon-Smash",
  "video-director-skill",
  "Whack-A-Meteor-2D-Space-Shooter",
] as const;
export const maxReadmeBytes = 8192;
export type ReadmeSnapshot = { markdown: string; truncated: boolean; fetchedAt: string };
type Index = Record<string, ReadmeSnapshot>;

export async function fetchReadme(repo: string, fetcher = fetch): Promise<ReadmeSnapshot | null> {
  if (!readmeRepos.some((allowed) => allowed === repo)) return null;
  try {
    const response = await fetcher(`https://api.github.com/repos/${OWNER}/${repo}/readme`, {
      method: "GET",
      redirect: "error",
      credentials: "omit",
      headers: {
        accept: "application/vnd.github.raw+json",
        "x-github-api-version": "2026-03-10",
        "user-agent": "DotanPersonalWebsite/1.0 (+https://dotanv.vercel.app)",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok || !response.body) return null;

    const bytes = new Uint8Array(maxReadmeBytes + 1);
    const reader = response.body.getReader();
    let length = 0;
    try {
      while (length < bytes.length) {
        const { value, done } = await reader.read();
        if (done) break;
        const next = value.subarray(0, bytes.length - length);
        bytes.set(next, length);
        length += next.length;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    const truncated = length > maxReadmeBytes;
    const markdown = new TextDecoder().decode(bytes.subarray(0, Math.min(length, maxReadmeBytes))).replace(/\uFFFD$/, "").trim();
    if (!markdown || markdown.includes("\0")) return null;
    return { markdown, truncated, fetchedAt: new Date().toISOString().slice(0, 10) };
  } catch {
    return null;
  }
}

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
