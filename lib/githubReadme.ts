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
export function resolveReadmeRepo(key: string | null) {
  return readmeRepos.find((name) => name.toLowerCase() === key);
}

export const maxReadmeBytes = 8192;
export type ReadmeSnapshot = { markdown: string; truncated: boolean; fetchedAt: string };


export async function fetchReadme(repo: string, fetcher = fetch, timeoutMs = 10_000): Promise<ReadmeSnapshot | null> {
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
      signal: AbortSignal.timeout(timeoutMs),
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
