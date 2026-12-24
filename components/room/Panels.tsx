"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { education } from "@/content/education";
import { experience } from "@/content/experience";
import { githubProfile } from "@/content/github-profile";
import { selectedProjectImages } from "@/content/selected-project-images";
import { frameUrl, roomPlayerUrl } from "@/content/room-embed";
import { ORBITAL_ROOM_PLAYER, POSEIDON_ITCH_PAGE, POSEIDON_STAGE_PLAYER, WHACK_GODOT_PLAYER, WHACK_UNITY_PAGE, extendedRoomRosterEnabled } from "@/content/poseidon-stage";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import { deskLinks, roomDeskProjects, roomPickerGames, type Game } from "./games";
import { createMapper, isArcadeKey } from "./arcadeInput";
import { ArcadePickerControls } from "./ArcadePickerControls";
import { EMBED_CHROME_PX, GAME_ASPECT } from "./stations";
import { cabinetTileSelection, focusSelectedCabinetTile, movePicker, pickerStep, type PickerDirection } from "./arcadePicker";
import { useRoom } from "./roomStore";
import { WhiteboardMarker } from "./WhiteboardMarker";
import { whiteboardCompanyLabel } from "./whiteboardFlip";
import githubCard from "./GitHubCard.module.css";

const cabinetCaption = "shrink-0 text-center text-[clamp(11px,2.4cqw,20px)] font-bold uppercase tracking-[0.3em] text-[#3ae8ff] [text-shadow:0_0_12px_#3ae8ff]";

const RepoReadme = dynamic(() => import("./RepoReadme"));

const years = (start: string, end: string) => (start === end ? start : `${start} – ${end}`);

export function ArcadePanel({ onPick }: { onPick: (g: Game) => void }) {
  const [selected, setSelected] = useState(0);
  const [extendedRoster] = useState(extendedRoomRosterEnabled);
  const games = roomPickerGames(extendedRoster);
  const [failedArt, setFailedArt] = useState<Set<string>>(() => new Set());
  const list = useRef<HTMLUListElement>(null);
  const tiles = useRef<(HTMLButtonElement | null)[]>([]);
  const setArcade = useRoom((st) => st.setArcade);
  // @property angle animation where the browser can register it; older WebKit pulses instead.
  const selectionMotion = typeof CSS !== "undefined" && typeof CSS.registerProperty === "function" ? "spin" : "pulse";
  useEffect(() => {
    focusSelectedCabinetTile(tiles.current, selected, document.activeElement);
  }, [selected]);
  // The cabinet's stick and buttons follow the picker's keys and taps too.
  const mapper = useMemo(() => createMapper("keys"), []);
  useEffect(() => () => setArcade(mapper.clear()), [mapper, setArcade]);
  const press = (code: string, down: boolean) => setArcade(mapper.feed({ kind: "key", code, down }));
  const onKeyChange = (e: React.KeyboardEvent, down: boolean) => {
    if (isArcadeKey(e.code) && !(down && e.repeat)) press(e.code, down);
    if (!down) return;
    // Arrow keys move through the 2-column grid, like a cabinet menu.
    if (!Object.hasOwn(pickerStep, e.key)) return;
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i >= 0) {
      e.preventDefault();
      items[movePicker(i, e.key as PickerDirection, items.length)]?.focus({ preventScroll: true });
    }
  };
  return (
    <>
    <div className="flex h-full w-full flex-col overflow-hidden rounded-[2.5%] bg-[#07060d] p-[3%] font-mono text-white">
      <h2 className={cabinetCaption}>
        Select a game
      </h2>
      {/* The list is a size container: tiles stay 16:9 and shrink to its height when it is
          short (landscape phones), so all four fit without a scroll or a crop. Sized from the
          panel's own box, not a viewport media query, so it holds through any rotation.
          The font size sits on the list so titles still follow the panel's width. */}
      <ul
        ref={list}
        role="listbox"
        aria-label="Select a game"
        tabIndex={-1}
        data-cabinet-motion={selectionMotion}
        onKeyDown={(e) => onKeyChange(e, true)}
        onKeyUp={(e) => onKeyChange(e, false)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArcade(mapper.clear());
        }}
        className="mt-[2.5%] grid min-h-0 flex-1 grid-cols-2 content-center gap-[2.5%] overflow-y-auto text-[clamp(11px,1.9cqw,17px)] [container-type:size]"
      >
        {games.map((g, i) => {
          const tile = cabinetTileSelection(i, selected);
          const art = g.image && !failedArt.has(g.url) ? g.image : null;
          // At most 85cqh wide: two 16:9 rows plus the 2.5% gap fill 2 × 85 × 9/16 + 2.5 ≈ 98% of the height.
          return (
            <li key={g.url} role="presentation" className="w-full max-w-[85cqh] odd:justify-self-end even:justify-self-start">
              <button
                ref={(node) => { tiles.current[i] = node; }}
                type="button"
                role="option"
                data-autofocus={i === 0 || undefined}
                data-cabinet-selected={tile["data-cabinet-selected"]}
                aria-selected={tile["aria-selected"]}
                tabIndex={tile.tabIndex}
                onFocus={() => setSelected(i)}
                onClick={() => onPick(g)}
                onPointerDown={() => press("Space", true)}
                onPointerUp={() => press("Space", false)}
                onPointerLeave={() => press("Space", false)}
                onPointerCancel={() => press("Space", false)}
                className="arcade-game-tile group relative block aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-gradient-to-br from-[#2b1055] to-[#0b6e78] text-left outline-none"
              >
                {art && (
                  <Image src={art.src} alt="" fill sizes="(min-width: 1024px) 32vw, 45vw" onError={() => setFailedArt((prev) => new Set(prev).add(g.url))} className="object-cover opacity-90 transition group-hover:scale-[1.03] group-hover:opacity-100 group-focus-visible:opacity-100" />
                )}
                <span className={art ? "sr-only" : "absolute inset-0 grid place-items-center px-1 text-center text-[clamp(10px,2.4cqw,20px)] font-bold tracking-wide text-white/90 [text-shadow:0_0_18px_#3ae8ff]"}>
                  {g.title}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p data-arcade-play-caption aria-hidden className={cn(cabinetCaption, "mt-[1%] truncate tracking-[0.22em]")}>
        Play {games[selected].title}
      </p>
    </div>
    <ArcadePickerControls move={(direction) => setSelected((i) => movePicker(i, direction, games.length))} press={press} confirm={() => onPick(games[selected])} />
    </>
  );
}

export function EmbedPlayer({ item, isGame, onClose, onFrameLoad }: { item: Pick<Game, "title" | "url">; isGame: boolean; onClose: () => void; onFrameLoad?: (frame: HTMLIFrameElement) => void }) {
  const poseidonPlayer = item.url === POSEIDON_STAGE_PLAYER;
  const orbitalOnDesk = !isGame && item.url === ORBITAL_ROOM_PLAYER;
  const whackOnDesk = !isGame && item.url === WHACK_GODOT_PLAYER;
  const shell = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [frameReady, setFrameReady] = useState(!isGame);
  // WebKit rejects this sandbox token; only grant it where the browser recognizes it.
  const orientationLock = isGame && typeof document !== 'undefined' && document.createElement('iframe').sandbox.supports('allow-orientation-lock')
    ? ' allow-orientation-lock'
    : '';
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === shell.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  useEffect(() => {
    const el = shell.current;
    if (!isGame || !el) return;
    const landscape = window.matchMedia("(max-height: 499px) and (orientation: landscape)");
    // The browser may still expose the preceding picker box after the React
    // commit. Start the iframe only once the actual shell can hold its game.
    const check = () => {
      const { width, height } = el.getBoundingClientRect();
      const pictureHeight = height - EMBED_CHROME_PX;
      if (width <= 0 || pictureHeight <= 0) return;
      if (landscape.matches && Math.abs(width / pictureHeight - GAME_ASPECT) >= 0.015) return;
      setFrameReady(true);
      observer.disconnect();
    };
    const observer = new ResizeObserver(check);
    observer.observe(el);
    check();
    return () => observer.disconnect();
  }, [isGame]);

  function toggleFullscreen() {
    if (document.fullscreenElement) return void document.exitFullscreen();
    const el = shell.current;
    // iPhone Safari has no element fullscreen: a new tab is the closest thing.
    if (!el?.requestFullscreen || !document.fullscreenEnabled) return void window.open(item.url, "_blank", "noopener");
    el.requestFullscreen().catch(() => window.open(item.url, "_blank", "noopener"));
  }

  const btn = "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-md px-2 text-[11px] font-semibold text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-white";
  const signal = (glyph: string, color: string) => (
    <span aria-hidden="true" className="grid size-[17px] place-items-center rounded-full text-[13px] leading-none text-black/85" style={{ backgroundColor: color }}>{glyph}</span>
  );
  const closeLabel = "Close project and go back to the project list";
  const fullLabel = full ? "Exit fullscreen" : "Fullscreen";
  return (
    <div ref={shell} data-embed-player className="relative grid h-full w-full overflow-hidden rounded-md bg-black font-sans text-white" style={{
      gridTemplateRows: `${EMBED_CHROME_PX}px minmax(0,1fr)`,
    }} data-game={isGame ? item.title : undefined}>
      {frameReady && <iframe
        onLoad={onFrameLoad ? (event) => onFrameLoad(event.currentTarget) : undefined}
        src={isGame ? roomPlayerUrl(item.url) : frameUrl(item.url)}
        title={item.title + (isGame ? " (playable game)" : " (live project)")}
        className="row-start-2 block h-full min-h-0 w-full border-0"
        // A game's own requestFullscreen would cover this whole page, including Open in new tab.
        // The button above fullscreens the shell instead, so the link stays on screen.
        allow={isGame ? "gamepad; autoplay" + (poseidonPlayer ? "" : "; clipboard-write") : whackOnDesk ? "gamepad; autoplay" : "fullscreen; clipboard-write"}
        sandbox={poseidonPlayer ? "allow-scripts allow-same-origin" : whackOnDesk ? "allow-scripts allow-same-origin" : isGame
          ? `allow-scripts allow-same-origin allow-pointer-lock allow-popups allow-forms${orientationLock}`
          : "allow-scripts allow-same-origin allow-forms allow-popups allow-downloads" + (orbitalOnDesk ? " allow-pointer-lock" : "")}
        referrerPolicy="strict-origin-when-cross-origin"
      />}
      {frameReady && !isGame && <div data-embed-chrome data-desk-window-chrome className="row-start-1 flex min-w-0 items-center border-b border-white/15 bg-[#10131e]">
        <button type="button" onClick={onClose} className={btn + " !min-h-[46px] !min-w-[46px]"} aria-label={closeLabel} title={closeLabel}>{signal("×", "#ff605c")}</button>
        <a href={item.url} target="_blank" rel="noopener" className={btn + " !min-h-[46px] !min-w-[46px]"} aria-label="Open in new tab" title="Open in new tab">{signal("↗", "#ffbd44")}</a>
        <button type="button" onClick={toggleFullscreen} className={btn + " !min-h-[46px] !min-w-[46px]"} data-autofocus aria-label={fullLabel} title={fullLabel}>{signal(full ? "−" : "⤢", "#52d36c")}</button>
        <h2 className="min-w-0 flex-1 truncate px-2 text-sm font-semibold" title={item.title}>{item.title}</h2>
      </div>}
      {frameReady && isGame && <div data-embed-chrome className="row-start-1 flex min-w-0 items-center justify-end gap-0.5 border-b border-white/15 bg-[#10131e] px-1.5">
        <h2 className="sr-only mr-auto min-w-0 flex-1 truncate pl-1 text-sm font-semibold [@container(min-width:440px)]:not-sr-only">{item.title}</h2>
        <button type="button" onClick={toggleFullscreen} className={btn} data-autofocus>
          {full ? "Exit fullscreen" : "Fullscreen"}
        </button>
        <a href={item.url} target="_blank" rel="noopener" className={btn} aria-label="Open in new tab">
          New tab
        </a>
        <button type="button" onClick={onClose} className={btn} aria-label={isGame ? "Close game and go back to the game list" : "Close project and go back to the project list"}>
          Close
        </button>
      </div>}
    </div>
  );
}

type Tab = "projects" | "github" | "linkedin";
const TABS: [Tab, string][] = [["projects", "Projects"], ["github", "GitHub"], ["linkedin", "LinkedIn"]];

export function ComputerPanel({ onPick }: { onPick: (project: ReturnType<typeof roomDeskProjects>[number]) => void }) {
  const [tab, setTab] = useState<Tab>("projects");
  const [projectDetail, setProjectDetail] = useState<(typeof deskLinks)[number] | null>(null);
  const [repoDetail, setRepoDetail] = useState<(typeof githubProfile.repos)[number] | null>(null);
  const address = tab === "github"
    ? repoDetail?.url ?? site.social.github
    : tab === "linkedin" ? site.social.linkedin : projectDetail?.url ?? "desk://projects";
  const currentDetail = tab === "github" ? repoDetail : tab === "projects" ? projectDetail : null;
  const browserPanel = useRef<HTMLDivElement>(null);
  const nextFocus = useRef<string | null>(null);
  useEffect(() => {
    const target = nextFocus.current;
    if (!target) return;
    nextFocus.current = null;
    const selector = target === "heading" ? "[data-desk-detail] h3" : `[data-desk-source="${CSS.escape(target)}"]`;
    browserPanel.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [currentDetail]);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  // Tabs pattern: arrows move between tabs, Tab goes into the content.
  const onTabArrow = (e: React.KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + TABS.length) % TABS.length;
    setTab(TABS[next][0]);
    tabs.current[next]?.focus();
  };
  return (
    <div ref={browserPanel} className="flex h-full w-full flex-col overflow-hidden rounded-[1.2%] bg-gradient-to-br from-[#1b2a4a] via-[#3a2a55] to-[#7a3b4b] font-sans text-white">
      <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 text-xs text-white/80">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-[#ff5f57]" />
        <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-[#febc2e]" />
        <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-[#28c840]" />
        <h2 className="sr-only">Desk computer</h2>
        <div role="tablist" aria-label="Desk computer" className="ml-2 flex min-w-0 gap-1 overflow-x-auto">
          {TABS.map(([id, label], i) => (
            <button
              key={id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`desk-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`desk-panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              data-autofocus={id === tab || undefined}
              onClick={() => setTab(id)}
              onKeyDown={(e) => onTabArrow(e, i)}
              className={cn(
                "min-h-8 whitespace-nowrap rounded-md px-3 font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-white/70",
                tab === id ? "bg-white/20 text-white" : "text-white/70 hover:bg-white/10 hover:text-white",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-black/20 px-2 py-1">
        {currentDetail && (
          <button type="button" onClick={() => { nextFocus.current = currentDetail.url; if (tab === "github") setRepoDetail(null); else setProjectDetail(null); }}
            className="min-h-11 shrink-0 rounded-md border border-white/20 px-2 text-xs hover:bg-white/15 focus-visible:outline focus-visible:outline-2">
            Back to list
          </button>
        )}
        <span className="min-w-0 flex-1 truncate rounded-md border border-white/15 bg-black/25 px-2 py-2 font-mono text-[11px] text-white/80"
          aria-label={`Current address: ${address}`} title={address}>{address}</span>
      </div>
      <div role="tabpanel" id={`desk-panel-${tab}`} aria-labelledby={`desk-tab-${tab}`} className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-[3%]">
        {tab === "projects" && (projectDetail
          ? <>
              <DeskDetail title={projectDetail.title} description={projectDetail.description} url={projectDetail.url}
                metadata={projectDetail.tags.join(" · ")} sourceUrl={projectDetail.sourceUrl} />
              {projectDetail.sourceUrl && <RepoReadme repoUrl={projectDetail.sourceUrl} />}
            </>
          : <ProjectsApp onPick={onPick} onBrowse={(p) => { nextFocus.current = "heading"; setProjectDetail(p); }} />)}
        {tab === "github" && (repoDetail
          ? <>
              <DeskDetail title={repoDetail.name} description={repoDetail.description} url={repoDetail.url}
                metadata={[repoDetail.language, `${repoDetail.stars} stars`, `Updated ${repoDetail.pushedAt}`].filter(Boolean).join(" · ")}
                note={`Public GitHub data, refreshed at site build (${githubProfile.fetchedAt}).`} />
              <RepoReadme repoUrl={repoDetail.url} />
            </>
          : <GitHubApp onBrowse={(r) => { nextFocus.current = "heading"; setRepoDetail(r); }} />)}
        {tab === "linkedin" && <LinkedInApp />}
      </div>
    </div>
  );
}

const pill = "inline-flex min-h-9 items-center rounded-full px-4 text-xs font-semibold";

function DeskDetail({ title, description, url, metadata, note, sourceUrl }: {
  title: string;
  description: string | null;
  url: string;
  metadata: string;
  note?: string;
  sourceUrl?: string;
}) {
  return (
    <article className="min-w-0 [overflow-wrap:anywhere] rounded-xl border border-white/15 bg-black/45 p-4" data-desk-detail>
      <h3 tabIndex={-1} className="text-lg font-semibold text-white">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-white/80">{description || "No public description."}</p>
      <p className="mt-3 text-xs text-white/70">{metadata}</p>
      {note && <p className="mt-2 text-xs text-white/65">{note}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={url} target="_blank" rel="noopener" className={cn(pill, "min-h-11 border border-white/25")}>Open original ↗</a>
        {sourceUrl && sourceUrl !== url && (
          <a href={sourceUrl} target="_blank" rel="noopener" className={cn(pill, "min-h-11 border border-white/25")}>Source on GitHub ↗</a>
        )}
      </div>
    </article>
  );
}

function ProjectsApp({ onPick, onBrowse }: {
  onPick: (project: ReturnType<typeof roomDeskProjects>[number]) => void;
  onBrowse: (project: (typeof deskLinks)[number]) => void;
}) {
  const [extendedRoster] = useState(extendedRoomRosterEnabled);
  return (
    <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))]">
      {roomDeskProjects(extendedRoster).map((p) => (
        <ProjectCard key={p.url} title={p.title} description={p.description} tags={p.tags} url={p.url} note={p.role}>
          <button type="button" onClick={() => onPick(p)} className={cn(pill, "bg-white text-black")}>
            Open project
          </button>
          {p.sourceUrl && <a href={p.sourceUrl} target="_blank" rel="noopener" className={cn(pill, "border border-white/25")}>Source ↗</a>}
        </ProjectCard>
      ))}
      {deskLinks.filter((p) => !extendedRoster || (p.url !== POSEIDON_ITCH_PAGE && p.url !== WHACK_UNITY_PAGE)).map((p) => (
        <ProjectCard key={p.url} title={p.title} description={p.description} tags={p.tags} url={p.url}>
          <button type="button" data-desk-source={p.url} onClick={() => onBrowse(p)} className={cn(pill, "bg-white text-black")}>View project</button>
          {p.sourceUrl && p.sourceUrl !== p.url && (
            <a href={p.sourceUrl} target="_blank" rel="noopener" className={cn(pill, "border border-white/25")}>
              Source ↗
            </a>
          )}
        </ProjectCard>
      ))}
    </ul>
  );
}

function ProjectCard({ title, description, tags, url, note, children }: { title: string; description: string; tags: string[]; url: string; note?: string; children: React.ReactNode }) {
  const img = selectedProjectImages[url === WHACK_GODOT_PLAYER ? WHACK_UNITY_PAGE : url];
  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-black/55 backdrop-blur">
      <div className="relative aspect-video bg-black/40">
        {img && <Image src={img.src} alt={img.alt} fill sizes="(min-width: 1024px) 30vw, 80vw" className="object-cover" />}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="mt-1 text-sm leading-relaxed text-white/75">{description}</p>
        {note && <p className="mt-2 text-xs text-white/55">{note}</p>}
        <p className="mt-2 flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <span key={t} className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/75">
              {t}
            </span>
          ))}
        </p>
        <p className="mt-auto flex flex-wrap gap-2 pt-3">{children}</p>
      </div>
    </li>
  );
}

const LEVEL = ["rgba(255,255,255,0.08)", "#0e4429", "#006d32", "#26a641", "#39d353"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LANG: Record<string, string> = { TypeScript: "#3178c6", JavaScript: "#f1e05a", "C#": "#178600", Python: "#3572A5", GDScript: "#355570" };

/** GitHub, rendered natively from the build-time snapshot (github.com refuses iframes). */
function GitHubApp({ onBrowse }: { onBrowse: (repo: (typeof githubProfile.repos)[number]) => void }) {
  const g = githubProfile;
  const { start, levels, total } = g.calendar;
  const day0 = Date.parse(start + "T00:00:00Z");
  const weeks = Math.ceil(levels.length / 7);
  const months: { x: number; label: string }[] = [];
  for (let w = 1; w < weeks - 2; w++) {
    const d = new Date(day0 + w * 7 * 864e5);
    if (d.getUTCDate() <= 7) months.push({ x: w, label: MONTHS[d.getUTCMonth()] });
  }
  return (
    <div className="space-y-4">
      <header className={cn(githubCard.card, "rounded-xl border border-white/10 bg-black/55 p-4 backdrop-blur")} data-github-profile>
        <Image src="/images/avatar.jpg" alt="" width={64} height={64} className={cn(githubCard.avatar, "rounded-full border border-white/20 object-cover")} data-github-avatar />
        <div className={githubCard.identity} data-github-identity>
          <h3 className="text-lg font-semibold leading-tight">{g.name}</h3>
          <p className="text-sm text-white/65">@{g.login}</p>
        </div>
        <ul aria-label="GitHub profile stats" className={cn(githubCard.stats, "flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/70")}>
          <li className="whitespace-nowrap"><b className="text-white">{g.publicRepos}</b> public repos</li>
          <li className="whitespace-nowrap"><b className="text-white">{g.followers}</b> {g.followers === 1 ? "follower" : "followers"}</li>
          <li className="whitespace-nowrap"><b className="text-white">{g.following}</b> following</li>
        </ul>
        <a href={site.social.github} target="_blank" rel="noopener" className={cn(pill, githubCard.action, "min-h-11 bg-white text-black")}>
          Open on GitHub ↗
        </a>
      </header>
      <section className="rounded-xl border border-white/10 bg-black/55 p-4 backdrop-blur" aria-label="Contributions">
        <h3 className="text-sm font-semibold">{total.toLocaleString("en")} contributions in the last year</h3>
        <svg viewBox={`-2 -12 ${weeks * 12 + 2} ${7 * 12 + 14}`} className="mt-2 w-full" role="img" aria-label={`Contribution calendar: ${total} contributions in the last year`}>
          {months.map((m) => (
            <text key={m.x} x={m.x * 12} y={-3} fontSize={8} fill="rgba(255,255,255,0.6)">
              {m.label}
            </text>
          ))}
          {levels.map((lv, i) => (
            <rect key={i} x={Math.floor(i / 7) * 12} y={(i % 7) * 12} width={10} height={10} rx={2} fill={LEVEL[lv] ?? LEVEL[0]} />
          ))}
        </svg>
      </section>
      <section aria-label="Top repositories">
        <h3 className="mb-2 text-sm font-semibold">Top repositories</h3>
        <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr))]">
          {g.repos.map((r) => (
            <li key={r.name} className="flex flex-col rounded-xl border border-white/10 bg-black/55 p-3 backdrop-blur">
              <button type="button" data-desk-source={r.url} onClick={() => onBrowse(r)} className="min-h-11 break-words text-left font-semibold text-[#7fb2ff] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2">{r.name}</button>
              <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-white/75">{r.description || "No description."}</p>
              <p className="mt-auto flex flex-wrap items-center gap-x-3 pt-2 text-[11px] text-white/60">
                {r.language && (
                  <span className="inline-flex items-center gap-1">
                    <span aria-hidden className="size-2.5 rounded-full" style={{ background: LANG[r.language] ?? "#aaa" }} />
                    {r.language}
                  </span>
                )}
                <span>★ {r.stars}</span>
                <span>Updated {r.pushedAt}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-[11px] text-white/50">Public GitHub data, refreshed at each site build ({g.fetchedAt}).</p>
    </div>
  );
}

/** LinkedIn won't load in a frame either: a profile card built from the site's own content. */
function LinkedInApp() {
  const current = experience.filter((e) => e.current);
  return (
    <article className="overflow-hidden rounded-xl border border-white/10 bg-[#1b1f23] text-white">
      <div aria-hidden className="h-16 bg-gradient-to-r from-[#0a66c2] via-[#3a2a55] to-[#7a3b4b]" />
      <div className="px-4 pb-4">
        <Image src="/images/avatar.jpg" alt="" width={80} height={80} className="-mt-10 size-20 rounded-full border-4 border-[#1b1f23] object-cover" />
        <h3 className="mt-2 text-lg font-semibold leading-tight">{site.fullName}</h3>
        <p className="text-sm text-white/80">{site.tagline}</p>
        <p className="mt-1 text-xs text-white/55">
          {site.location}
          {current.length > 0 && ` · ${current.map((e) => e.company).join(", ")}`}
        </p>
        <a href={site.social.linkedin} target="_blank" rel="noopener" className={cn(pill, "mt-3 bg-[#0a66c2] text-white")}>
          View on LinkedIn ↗
        </a>
        <p className="mt-3 text-xs text-white/70">Portfolio view · the live profile opens on LinkedIn.</p>
        <h4 className="mt-5 text-sm font-semibold">Experience</h4>
        <ul className="mt-2 space-y-3">
          {experience.slice(0, 3).map((e) => (
            <li key={e.slug} className="text-sm">
              <p className="font-semibold">{e.role}</p>
              <p className="text-white/75">{e.company}</p>
              <p className="text-xs text-white/50">{years(e.start, e.end)}</p>
            </li>
          ))}
        </ul>
        <h4 className="mt-5 text-sm font-semibold">Education</h4>
        <ul className="mt-2 space-y-3">
          {education.slice(0, 2).map((e) => (
            <li key={e.slug} className="text-sm">
              <p className="font-semibold">{e.school}</p>
              <p className="text-white/75">{e.degree}</p>
              <p className="text-xs text-white/50">{years(e.start, e.end)}</p>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

export function WhiteboardPanel({ className }: { className: string }) {
  const sections = [
    { title: "Experience", items: experience.map((e) => ({ key: `experience:${e.slug}`, head: whiteboardCompanyLabel(e.company), sub: e.role, when: years(e.start, e.end), bullets: e.bullets })) },
    { title: "Education", items: education.map((e) => ({ key: `education:${e.slug}`, head: e.school, sub: e.degree, when: years(e.start, e.end), bullets: e.bullets })) },
  ];
  return (
    <WhiteboardMarker className={className}>
      {(side, detail, openDetail) => {
        if (side === "back") {
          const entry = detail ? sections.flatMap((section) => section.items).find((item) => item.key === detail) : null;
          if (!entry) return null;
          return (
            <article className="mx-auto max-w-[39em] px-[4%] py-[3%]">
              <h2 className="text-[2em] font-bold leading-none text-[#1f4fa8]">{entry.head}</h2>
              <p className="mt-2 text-[1.18em] leading-tight text-[#1f4fa8]">{entry.sub} <span className="text-[#b3262d]">({entry.when})</span></p>
              <ul className="mt-4 list-[circle] space-y-2 pl-[1.5em] text-[1.08em] font-medium leading-snug">
                {entry.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
              </ul>
            </article>
          );
        }
        return (
          <div className="room-board-cols">
            {sections.map((section) => (
              <section key={section.title} className="mb-4">
                <h2 className="text-[1.9em] font-bold leading-none text-[#1f4fa8] underline decoration-[#1f4fa8]/60 decoration-2 underline-offset-[6px]">{section.title}</h2>
                <ul className="mt-3 space-y-3">
                  {section.items.map((item) => (
                    <li key={item.key} className="break-inside-avoid-column">
                      <button type="button" onClick={() => openDetail(item.key)}
                        className="group block rounded-sm text-left hover:text-[#1f4fa8] focus-visible:outline-2 focus-visible:outline-[#204ca0]">
                        <span className="block text-[1.3em] font-bold leading-tight group-hover:underline">
                          {item.head} <span className="font-medium text-[#b3262d]">({item.when})</span>
                        </span>
                        <span className="block text-[1.1em] font-medium leading-tight text-[#1f4fa8]">{item.sub}</span>
                      </button>
                      <ul className="mt-1 list-[circle] space-y-0.5 pl-[1.6em] text-[1em] font-medium leading-snug">
                        {item.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                      </ul>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        );
      }}
    </WhiteboardMarker>
  );
}
