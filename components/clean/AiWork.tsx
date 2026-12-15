import { aiProjects } from "@/content/ai-projects";

export function AiWork() {
  return (
    <section
      id="ai"
      aria-labelledby="ai-heading"
      className="relative mx-auto w-full max-w-page scroll-mt-24 px-6 py-32 md:px-8 md:py-48"
    >
      <h2 id="ai-heading" className="font-display text-4xl font-semibold tracking-tight text-balance md:text-6xl">
        AI engineering
      </h2>
      <p className="mt-6 max-w-prose text-pretty text-lg leading-relaxed text-ink/80">
        Practical agent tooling and LLM apps I build and run on my own projects.
      </p>
      <ul className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
        {aiProjects.map((p) => (
          <li key={p.slug} className="min-w-0">
            <article className="flex h-full flex-col gap-3 rounded-2xl border border-line bg-canvas-raised/60 p-5 backdrop-blur-md md:p-6">
              <h3 className="font-display text-2xl font-semibold tracking-tight text-balance">{p.title}</h3>
              <p className="text-pretty text-base leading-relaxed text-ink/80 md:text-lg">{p.description}</p>
              <p className="font-mono text-xs uppercase tracking-[0.15em] text-ink/60">{p.tags.join(" · ")}</p>
              <a href={p.url} target="_blank" rel="noreferrer noopener" className="mt-auto font-medium hover:underline">
                {p.schemaType === "TechArticle" ? "Read the write-up" : "View source on GitHub"} →
              </a>
            </article>
          </li>
        ))}
      </ul>
    </section>
  );
}
