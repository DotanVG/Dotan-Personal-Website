"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { education } from "@/content/education";
import { experience } from "@/content/experience";
import { selectedProjectImages } from "@/content/selected-project-images";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import { deskProjects, games, type Game } from "./games";

const years = (start: string, end: string) => (start === end ? start : `${start} – ${end}`);

export function ArcadePanel({ onPick }: { onPick: (g: Game) => void }) {
  return (
    <div className="room-crt flex h-full w-full flex-col overflow-hidden rounded-[2.5%] bg-[#07060d] p-[3%] font-mono text-white">
      <h2 className="text-center text-[clamp(12px,2.4cqw,20px)] font-bold uppercase tracking-[0.3em] text-[#3ae8ff] [text-shadow:0_0_12px_#3ae8ff]">
        Select a game
      </h2>
      <ul className="mt-[2.5%] grid min-h-0 flex-1 grid-cols-2 gap-[2.5%] overflow-y-auto">
        {games.map((g, i) => (
          <li key={g.url} className="min-h-0">
            <button
              type="button"
              data-autofocus={i === 0 || undefined}
              onClick={() => onPick(g)}
              className="group relative flex h-full min-h-16 w-full flex-col justify-end overflow-hidden rounded-lg border border-white/10 bg-gradient-to-br from-[#2b1055] to-[#0b6e78] text-left transition hover:border-[#3ae8ff] focus-visible:border-[#3ae8ff]"
            >
              {g.image ? (
                <Image src={g.image.src} alt="" fill sizes="(min-width: 1024px) 30vw, 45vw" className="object-cover opacity-90 transition group-hover:opacity-100" />
              ) : (
                <span aria-hidden className="absolute inset-0 grid place-items-center text-[clamp(16px,4cqw,40px)] font-bold tracking-wide text-white/90 [text-shadow:0_0_18px_#3ae8ff]">
                  {g.title}
                </span>
              )}
              <span className="relative bg-gradient-to-t from-black/90 to-transparent px-3 pb-2 pt-6 text-[clamp(11px,1.9cqw,17px)] font-bold">
                {g.title}
                {!g.embed && <span className="ml-2 text-[0.75em] font-normal text-white/60">opens in a new tab</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GamePlayer({ game, onClose }: { game: Game; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) return void document.exitFullscreen();
    const el = box.current;
    // iPhone Safari has no element fullscreen: a new tab is the closest thing.
    if (!el?.requestFullscreen || !document.fullscreenEnabled) return void window.open(game.url, "_blank", "noopener");
    el.requestFullscreen().catch(() => window.open(game.url, "_blank", "noopener"));
  }

  const btn = "inline-flex min-h-9 items-center rounded-full border border-white/15 bg-white/5 px-3 text-xs font-medium text-white/85 transition hover:bg-white/15 hover:text-white";
  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-[1.5%] bg-black font-sans text-white" data-game={game.title}>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <h2 className="mr-auto truncate text-sm font-semibold">{game.title}</h2>
        {game.embed && (
          <button type="button" onClick={toggleFullscreen} className={btn} data-autofocus>
            {full ? "Exit fullscreen" : "Fullscreen"}
          </button>
        )}
        <a href={game.url} target="_blank" rel="noopener" className={btn}>
          Open in new tab ↗
        </a>
        <button type="button" onClick={onClose} className={btn} aria-label="Close game and go back to the game list">
          Close
        </button>
      </div>
      <div ref={box} className="relative min-h-0 flex-1 bg-black">
        {game.embed ? (
          <iframe
            src={game.url}
            title={`${game.title} (playable game)`}
            className="absolute inset-0 h-full w-full border-0"
            loading="lazy"
            allow="fullscreen; gamepad; autoplay; clipboard-write"
            sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-popups allow-forms allow-orientation-lock"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center overflow-y-auto p-4">
            {game.image && <Image src={game.image.src} alt={game.image.alt} fill sizes="80vw" className="object-cover opacity-35 blur-[2px]" />}
            <div className="relative max-w-md text-center">
              {game.description && <p className="text-pretty text-sm leading-relaxed text-white/85">{game.description}</p>}
              <a
                href={game.url}
                target="_blank"
                rel="noopener"
                data-autofocus
                className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#3ae8ff] px-6 font-semibold text-black"
              >
                Play {game.title} ↗
              </a>
              <p className="mt-3 text-xs text-white/60">This game runs on its own site, so it opens in a new tab.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ComputerPanel() {
  const links = [
    ["GitHub", site.social.github],
    ["itch.io", site.social.itch],
    ["LinkedIn", site.social.linkedin],
  ] as const;
  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-[1.2%] bg-gradient-to-br from-[#1b2a4a] via-[#3a2a55] to-[#7a3b4b] font-sans text-white">
      <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 text-xs text-white/80">
        <span aria-hidden className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span aria-hidden className="size-2.5 rounded-full bg-[#febc2e]" />
        <span aria-hidden className="size-2.5 rounded-full bg-[#28c840]" />
        <h2 className="ml-2 font-semibold">Projects</h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-[3%]">
        <ul className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
          {deskProjects.map((p, i) => {
            const img = selectedProjectImages[p.url];
            return (
              <li key={p.url} className="overflow-hidden rounded-xl border border-white/10 bg-black/55 backdrop-blur">
                {img && (
                  <div className="relative aspect-video">
                    <Image src={img.src} alt={img.alt} fill sizes="(min-width: 1024px) 40vw, 80vw" className="object-cover" />
                  </div>
                )}
                <div className="p-4">
                  <h3 className="text-base font-semibold">{p.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-white/75">{p.description}</p>
                  <p className="mt-2 text-xs text-white/55">{p.role}</p>
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {p.tags.map((t) => (
                      <span key={t} className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/75">
                        {t}
                      </span>
                    ))}
                  </p>
                  <p className="mt-3 flex gap-2">
                    <a href={p.url} target="_blank" rel="noopener" data-autofocus={i === 0 || undefined} className="inline-flex min-h-9 items-center rounded-full bg-white px-4 text-xs font-semibold text-black">
                      Open live ↗
                    </a>
                    <a href={p.sourceUrl} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center rounded-full border border-white/25 px-4 text-xs font-semibold">
                      Source ↗
                    </a>
                  </p>
                </div>
              </li>
            );
          })}
          <li className="rounded-xl border border-white/10 bg-black/40 p-4 backdrop-blur">
            <h3 className="text-base font-semibold">More work</h3>
            <ul className="mt-2 space-y-1.5 text-sm">
              {links.map(([label, href]) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noopener" className="text-white/85 underline-offset-4 hover:text-white hover:underline">
                    {label} ↗
                  </a>
                </li>
              ))}
            </ul>
          </li>
        </ul>
      </div>
    </div>
  );
}

export function WhiteboardPanel({ className }: { className: string }) {
  const sections = [
    { title: "Experience", items: experience.map((e) => ({ key: e.slug, head: e.company, sub: e.role, when: years(e.start, e.end), bullets: e.bullets })) },
    { title: "Education", items: education.map((e) => ({ key: e.slug, head: e.school, sub: e.degree, when: years(e.start, e.end), bullets: e.bullets })) },
  ];
  return (
    <div
      className={cn("room-board h-full w-full overflow-y-auto rounded-[0.6%] bg-gradient-to-br from-[#fbfbf8] to-[#eceee9] px-[3%] py-[2.5%] text-[#1b1d22]", className)}
      tabIndex={0}
      data-autofocus
      aria-label="Career timeline"
    >
      <div className="room-board-cols">
        {sections.map((s) => (
          <section key={s.title} className="mb-4">
            <h2 className="text-[1.9em] font-bold leading-none text-[#1f4fa8] underline decoration-[#1f4fa8]/60 decoration-2 underline-offset-[6px]">{s.title}</h2>
            <ul className="mt-3 space-y-3">
              {s.items.map((it) => (
                <li key={it.key} className="break-inside-avoid-column">
                  <p className="text-[1.3em] font-bold leading-tight">
                    {it.head} <span className="font-medium text-[#b3262d]">({it.when})</span>
                  </p>
                  <p className="text-[1.1em] font-medium leading-tight text-[#1f4fa8]">{it.sub}</p>
                  <ul className="mt-1 list-[circle] space-y-0.5 pl-[1.6em] text-[1em] font-medium leading-snug">
                    {it.bullets.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
