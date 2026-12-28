import { fetchReadme, resolveReadmeRepo, type ReadmeSnapshot } from "../../../lib/githubReadme";

const cache = new Map<string, { expires: number; value: Promise<ReadmeSnapshot | null> }>();

export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("repo");
  const repo = resolveReadmeRepo(key);
  if (!repo) return new Response(null, { status: 404 });
  let hit = cache.get(repo);
  if (!hit || hit.expires <= Date.now()) {
    hit = { expires: Date.now() + 30_000, value: fetchReadme(repo, fetch, 1_500) };
    const pending = hit;
    cache.set(repo, pending);
    void pending.value.then((value) => {
      if (value) pending.expires = Date.now() + 300_000;
    });
  }
  return Response.json(await hit.value);
}