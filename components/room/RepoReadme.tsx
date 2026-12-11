import Markdown from "react-markdown";
import snapshots from "@/content/github-readmes.json";
import type { ReadmeSnapshot } from "@/scripts/fetch-github-readmes";

const index: Readonly<Record<string, ReadmeSnapshot>> = snapshots;
const markdownElements = ["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "em", "strong", "code", "pre", "blockquote", "hr", "br"];
const heading = { h1: "h5", h2: "h5", h3: "h5", h4: "h5", h5: "h5", h6: "h5" } as const;

/** Display only parsed text — no README HTML, external media, or untrusted links. */
export default function RepoReadme({ repoUrl }: { repoUrl: string }) {
  const repo = /^https:\/\/github\.com\/DotanVG\/([\w.-]+)\/?$/i.exec(repoUrl)?.[1]?.toLowerCase();
  const readme = repo && Object.hasOwn(index, repo) ? index[repo] : null;
  if (!repo) return null;
  if (!readme) return <p className="mt-3 text-xs text-white/70">No README snapshot available. Open the original repository for more.</p>;
  return (
    <section data-desk-readme={repo} className="mt-3 break-words rounded-xl border border-white/15 bg-black/45 px-3 py-4 text-white/85">
      <h4 className="text-sm font-semibold text-white">README</h4>
      <p className="mb-3 text-[11px] text-white/65">
        From the public GitHub repository · Snapshot {readme.fetchedAt}
        {readme.truncated ? " · Excerpt" : ""}
      </p>
      <div className="space-y-2 text-sm leading-relaxed [&_blockquote]:border-s-2 [&_blockquote]:border-white/30 [&_blockquote]:ps-2 [&_h5]:pt-2 [&_h5]:font-semibold [&_h5]:text-white [&_ol]:list-decimal [&_ol]:ps-5 [&_pre]:overflow-x-auto [&_pre]:rounded [&_pre]:bg-black/35 [&_pre]:p-2 [&_ul]:list-disc [&_ul]:ps-5">
        <Markdown skipHtml allowedElements={markdownElements} unwrapDisallowed components={heading}>
          {readme.markdown}
        </Markdown>
      </div>
    </section>
  );
}
