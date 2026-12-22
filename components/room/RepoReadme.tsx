import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import snapshots from "@/content/github-readmes.json";
import type { ReadmeSnapshot } from "@/scripts/fetch-github-readmes";
import { readmeImage, remarkReadmeImages } from "./readmeImage";
import { readmeLink } from "./readmeLink";
import styles from "./RepoReadme.module.css";

const index: Readonly<Record<string, ReadmeSnapshot>> = snapshots;
const markdownElements = ["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "em", "strong",
  "del", "code", "pre", "blockquote", "hr", "br", "a", "img", "table", "thead", "tbody", "tr", "th", "td",
  "input", "sup", "section"];

/** Render an existing public snapshot, allowing only raster images from its public repository. */
export default function RepoReadme({ repoUrl }: { repoUrl: string }) {
  const repo = /^https:\/\/github\.com\/DotanVG\/([\w.-]+)\/?$/i.exec(repoUrl)?.[1]?.toLowerCase();
  const readme = repo && Object.hasOwn(index, repo) ? index[repo] : null;
  if (!repo) return null;
  if (!readme) return <p className="mt-3 text-xs text-white/70">No README snapshot available. Open the original repository for more.</p>;
  return (
    <section data-desk-readme={repo} className={styles.card}>
      <h4 className={styles.label}>README</h4>
      <p className={styles.source}>
        Public GitHub snapshot · {readme.fetchedAt}{readme.truncated ? " · Excerpt" : ""}
      </p>
      <div className={styles.markdown}>
        <Markdown skipHtml remarkPlugins={[remarkGfm, remarkReadmeImages(repoUrl)]} allowedElements={markdownElements} unwrapDisallowed
          components={{
            h1: ({ children }) => <h5 className={styles.title}>{children}</h5>,
            h2: ({ children }) => <h6 className={styles.section}>{children}</h6>,
            h3: ({ children }) => <h6 className={styles.subsection}>{children}</h6>,
            h4: ({ children }) => <h6 className={styles.subsection}>{children}</h6>,
            h5: ({ children }) => <h6 className={styles.subsection}>{children}</h6>,
            h6: ({ children }) => <h6 className={styles.subsection}>{children}</h6>,
            a: ({ href, children, title }) => {
              const safeHref = readmeLink(repoUrl, href);
              return safeHref
                ? <a href={safeHref} title={title} target="_blank" rel="noopener noreferrer">{children}</a>
                : <>{children}</>;
            },
            img: ({ src, alt }) => {
              const safeSrc = typeof src === "string" ? readmeImage(repoUrl, src) : undefined;
              if (!safeSrc) return alt ? <span className={styles.image}>{alt}</span> : null;
              // Keep GitHub's original GIF bytes; no image processing, proxy or credentials.
              // eslint-disable-next-line @next/next/no-img-element
              return <img className={styles.media} src={safeSrc} alt={alt ?? ""} loading="lazy" decoding="async" crossOrigin="anonymous" referrerPolicy="no-referrer" />;
            },
            input: ({ checked }) => <input type="checkbox" checked={checked ?? false} disabled aria-label={checked ? "Completed" : "Not completed"} />,
            table: ({ children }) => (
              <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="README table">
                <table>{children}</table>
              </div>
            ),
          }}>
          {readme.markdown}
        </Markdown>
      </div>
    </section>
  );
}
