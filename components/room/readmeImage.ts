/** Resolve raster artwork only within the public repository whose README is shown. */
export function readmeImage(repoUrl: string, src?: string): string | undefined {
  if (!src || src !== src.trim() || src.startsWith("//") || /[\\\x00-\x20\x7f]/.test(src)
    || /%(?![a-f\d]{2})|%(?:2e|2f|5c|25|0[0-9a-f])/i.test(src)) return;
  try {
    const repo = new URL(repoUrl);
    const name = /^\/DotanVG\/([\w.-]+)\/?$/i.exec(repo.pathname)?.[1];
    if (repo.origin !== "https://github.com" || !name || name === "." || name === "..") return;
    const absolute = /^[a-z][a-z\d+.-]*:/i.test(src) || src.startsWith("/");
    const rawOrigin = "https://raw.githubusercontent.com";
    const base = `${rawOrigin}/DotanVG/${name}/HEAD/`;
    const url = new URL(src, absolute ? repo.origin : base);
    if (url.protocol !== "https:" || url.username || url.password || url.hash) return;
    let parts = url.pathname.split("/").slice(1);
    if (url.origin === repo.origin && /^(blob|raw)$/.test(parts[2] ?? "")) {
      parts = [...parts.slice(0, 2), ...parts.slice(3)];
    } else if (url.origin !== rawOrigin) return;
    if (parts[0]?.toLowerCase() !== "dotanvg" || parts[1]?.toLowerCase() !== name.toLowerCase()
      || parts.length < 4 || !/\.(?:gif|png|jpe?g|webp|avif)$/i.test(parts.at(-1) ?? "")
      || !parts.slice(2).every((part) => part && part !== "." && part !== "..")
      || (!absolute && !url.href.startsWith(base))) return;
    return rawOrigin + "/" + parts.join("/");
  } catch {
    return;
  }
}

type ReadmeNode = { type: string; value?: string; url?: string; alt?: string; children?: ReadmeNode[] };

/** Convert only literal img attributes in GitHub HTML blocks, never the HTML itself. */
export function remarkReadmeImages(repoUrl: string) {
  return () => (root: ReadmeNode) => {
    function visit(parent: ReadmeNode) {
      if (!parent.children) return;
      parent.children = parent.children.flatMap((node) => {
        if (node.type !== "html") {
          visit(node);
          return [node];
        }
        const html = (node.value ?? "").replace(/<!--[\s\S]*?(?:-->|$)/g, "");
        const images = [...html.matchAll(/<img\b((?:"[^"]*"|'[^']*'|[^"'<>])*)>/gi)].flatMap((tag) => {
          const attributes = new Map<string, string>();
          for (const a of tag[1].matchAll(/\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
            const name = a[1].toLowerCase();
            if (!attributes.has(name)) attributes.set(name, a[2] ?? a[3] ?? "");
          }
          const url = readmeImage(repoUrl, attributes.get("src"));
          return url ? [{ type: "image", url, alt: attributes.get("alt") ?? "" }] : [];
        });
        return images.length ? (parent.type === "root" ? images.map((image) => ({type:"paragraph", children:[image]})) : images) : [node];
      });
    }
    visit(root);
  };
}
