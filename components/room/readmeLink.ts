/** Resolve README links like GitHub, without using them to fetch content or navigating this screen. */
export function readmeLink(repoUrl: string, href?: string): string | undefined {
  if (!href || href !== href.trim() || href.startsWith("//") || href.includes("\\")
    || [...href].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return;
  try {
    const repo = new URL(repoUrl);
    if (repo.origin !== "https://github.com" || !/^\/DotanVG\/[\w.-]+\/?$/i.test(repo.pathname)) return;
    const repoPath = repo.pathname.replace(/\/$/, "");
    const relative = !/^[a-z][a-z\d+.-]*:/i.test(href);
    const url = new URL(href, href.startsWith("#") ? repo.origin + repoPath : repo.origin + repoPath + "/blob/HEAD/");
    if (url.protocol !== "https:" || url.username || url.password) return;
    if (relative && url.origin !== repo.origin) return;
    if (relative && !href.startsWith("/") && !href.startsWith("#") && !url.pathname.startsWith(repoPath + "/blob/HEAD/")) return;
    return url.href;
  } catch {
    return;
  }
}
