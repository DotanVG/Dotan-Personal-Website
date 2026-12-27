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

type Tab = "projects" | "linkedin" | "inception";
type Project = (typeof deskLinks)[number] | ReturnType<typeof roomDeskProjects>[number];
type Repo = (typeof githubProfile.repos)[number];
type DeskEntry = { kind: "project"; value: Project } | { kind: "repo"; value: Repo };
const TABS: [Tab, string][] = [["projects", "Projects"], ["linkedin", "LinkedIn"], ["inception", "Inception"]];
const repoKey = (url?: string) => /^https:\/\/github\.com\/DotanVG\/([\w.-]+)\/?$/i.exec(url ?? "")?.[1].toLowerCase();

export function ComputerPanel({ onPick, onInception }: { onPick: (project: ReturnType<typeof roomDeskProjects>[number]) => void; onInception: () => void }) {
  const [tab, setTab] = useState<Tab>("projects");
  const [entry, setEntry] = useState<DeskEntry | null>(null);
  const current = tab === "projects" ? entry : null;
  const address = tab === "linkedin" ? site.social.linkedin
    : tab === "inception" ? site.url : current?.value.url ?? site.social.github;
  const browserPanel = useRef<HTMLDivElement>(null);
  const nextFocus = useRef<string | null>(null);
  const touchStart = useRef<{ id: number; x: number; y: number } | null>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabTap = useRef<{ id: number; x: number; y: number; tab: Tab } | null>(null);
  useEffect(() => {
    const target = nextFocus.current;
    if (!target) return;
    nextFocus.current = null;
    const selector = target === "heading" ? "[data-desk-detail] h3" : '[data-desk-source="' + CSS.escape(target) + '"]';
    const button = browserPanel.current?.querySelector<HTMLElement>(selector);
    if (button) button.focus();
  }, [current]);
  const browse = (value: DeskEntry) => {
    nextFocus.current = "heading";
    setEntry(value);
  };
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
      <div className="flex shrink-0 items-center gap-1.5 bg-white/10 px-2 py-1.5 text-xs text-white/80">
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-[#ff5f57]" />
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-[#febc2e]" />
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-[#28c840]" />
        <h2 className="sr-only">Desk computer</h2>
        <div role="tablist" aria-label="Desk computer" className="ml-1 flex min-w-0 gap-1">
          {TABS.map(([id, label], i) => (
            <button
              key={id}
              ref={(el) => { tabs.current[i] = el; }}
              type="button"
              role="tab"
              id={"desk-tab-" + id}
              aria-selected={tab === id}
              aria-controls={"desk-panel-" + id}
              tabIndex={tab === id ? 0 : -1}
              data-autofocus={id === tab || undefined}
              onPointerDown={(e) => {
                tabTap.current = e.isPrimary && e.pointerType === "touch"
                  ? { id: e.pointerId, x: e.clientX, y: e.clientY, tab: id } : null;
              }}
              onPointerCancel={() => { tabTap.current = null; }}
              onPointerUp={(e) => {
                const tap = tabTap.current;
                tabTap.current = null;
                // The first compatibility click immediately after a mobile
                // swipe can be dropped even though its real tap is delivered.
                if (tap?.id !== e.pointerId || tap.tab !== id || Math.hypot(tap.x - e.clientX, tap.y - e.clientY) > 12) return;
                const hit = e.currentTarget.ownerDocument.elementFromPoint(e.clientX, e.clientY);
                if (hit && e.currentTarget.contains(hit)) setTab(id);
              }}
              onClick={() => setTab(id)}
              onKeyDown={(e) => onTabArrow(e, i)}
              className={cn(
                "min-h-9 whitespace-nowrap rounded-md px-2 font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-white/70",
                tab === id ? "bg-white/20 text-white" : "text-white/70 hover:bg-white/10 hover:text-white",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-black/20 px-2 py-1">
        {current && (
          <button type="button" onClick={() => { nextFocus.current = current.value.url; setEntry(null); }}
            className="min-h-11 shrink-0 rounded-md border border-white/20 px-2 text-xs hover:bg-white/15 focus-visible:outline focus-visible:outline-2">
            Back to list
          </button>
        )}
        <span className="min-w-0 flex-1 truncate rounded-md border border-white/15 bg-black/25 px-2 py-2 font-mono text-[11px] text-white/80"
          aria-label={"Current address: " + address} title={address}>{address}</span>
      </div>
      <div key={tab} role="tabpanel" id={"desk-panel-" + tab} aria-labelledby={"desk-tab-" + tab}
        className="min-h-0 min-w-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto p-[3%]"
        onPointerDown={(e) => {
          const target = e.target as Element;
          touchStart.current = e.isPrimary && e.pointerType === "touch" && !target.closest("a,button,input,[data-desk-readme]")
            ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
        }}
        onPointerCancel={() => { touchStart.current = null; }}
        onPointerUp={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start || start.id !== e.pointerId) return;
          const dx = e.clientX - start.x, dy = Math.abs(e.clientY - start.y);
          if (Math.abs(dx) < 55 || Math.abs(dx) < dy * 1.5) return;
          const next = TABS[TABS.findIndex(([id]) => id === tab) + (dx < 0 ? 1 : -1)];
          if (next) setTab(next[0]);
        }}>
        {tab === "projects" && (!current
          ? <ProjectsApp onPick={onPick} onBrowse={(value) => browse({ kind: "project", value })} onRepo={(value) => browse({ kind: "repo", value })} />
          : current.kind === "project" ? <>
              <DeskDetail title={current.value.title} description={current.value.description} url={current.value.url}
                metadata={current.value.tags.join(" · ")} sourceUrl={current.value.sourceUrl} />
              {current.value.sourceUrl && <RepoReadme repoUrl={current.value.sourceUrl} />}
            </> : <>
              <DeskDetail title={current.value.name} description={current.value.description} url={current.value.url}
                metadata={[current.value.language, current.value.stars + " stars", "Updated " + current.value.pushedAt].filter(Boolean).join(" · ")}
                note={"Public GitHub data, refreshed at site build (" + githubProfile.fetchedAt + ")."} />
              <RepoReadme repoUrl={current.value.url} />
            </>)}
        {tab === "linkedin" && <LinkedInApp />}
        {tab === "inception" && (
          <section className="grid min-h-full place-content-center justify-items-center gap-3 rounded-xl border border-cyan-200/15 bg-black/25 p-4 text-center">
            <h3 className="text-lg font-semibold">Inception</h3>
            <button type="button" onClick={onInception} aria-label="Open personal site (Inception)" data-inception-launch
              className="min-h-11 rounded-md border border-cyan-200/30 bg-cyan-400/15 px-3 text-sm font-semibold text-cyan-50 hover:bg-cyan-300/25 focus-visible:outline focus-visible:outline-2">
              Open personal site
            </button>
          </section>
        )}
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

function ProjectsApp({ onPick, onBrowse, onRepo }: {
  onPick: (project: ReturnType<typeof roomDeskProjects>[number]) => void;
  onBrowse: (project: Project) => void;
  onRepo: (repo: Repo) => void;
}) {
  const [extendedRoster] = useState(extendedRoomRosterEnabled);
  const playable = roomDeskProjects(extendedRoster);
  const featured = deskLinks.filter((p) => !extendedRoster || (p.url !== POSEIDON_ITCH_PAGE && p.url !== WHACK_UNITY_PAGE));
  const listed = new Set([...playable, ...featured].map((p) => repoKey(p.sourceUrl) ?? repoKey(p.url)).filter(Boolean));
  const repos = githubProfile.repos.filter((r) => !listed.has(repoKey(r.url)));
  return (
    <div className="space-y-4">
      <GitHubOverview />
      <section aria-label="Featured projects">
        <h3 className="mb-2 text-sm font-semibold">Featured projects</h3>
        <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))]">
          {playable.map((p) => (
            <ProjectCard key={p.url} title={p.title} description={p.description} tags={p.tags} url={p.url} note={p.role}>
              <button type="button" onClick={() => onPick(p)} className={cn(pill, "bg-white text-black")}>Open project</button>
              {p.sourceUrl && <>
                <button type="button" data-desk-source={p.url} onClick={() => onBrowse(p)} className={cn(pill, "border border-white/25")}>View project</button>
                <a href={p.sourceUrl} target="_blank" rel="noopener" className={cn(pill, "border border-white/25")}>Source ↗</a>
              </>}
            </ProjectCard>
          ))}
          {featured.map((p) => (
            <ProjectCard key={p.url} title={p.title} description={p.description} tags={p.tags} url={p.url}>
              <button type="button" data-desk-source={p.url} onClick={() => onBrowse(p)} className={cn(pill, "bg-white text-black")}>View project</button>
              {p.sourceUrl && p.sourceUrl !== p.url && (
                <a href={p.sourceUrl} target="_blank" rel="noopener" className={cn(pill, "border border-white/25")}>Source ↗</a>
              )}
            </ProjectCard>
          ))}
        </ul>
      </section>
      {repos.length > 0 && <RepositoryList repos={repos} onBrowse={onRepo} />}
    </div>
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
function GitHubOverview() {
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
    </div>
  );
}

function RepositoryList({ repos, onBrowse }: { repos: Repo[]; onBrowse: (value: Repo) => void }) {
  return (
    <div className="space-y-2">
      <section aria-label="Top repositories">
        <h3 className="mb-2 text-sm font-semibold">Top repositories</h3>
        <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr))]">
          {repos.map((r) => (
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
      <p className="text-[11px] text-white/50">Public GitHub data, refreshed at each site build ({githubProfile.fetchedAt}).</p>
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
