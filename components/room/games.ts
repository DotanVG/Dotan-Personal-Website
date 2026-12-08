import { selectedProjects } from "@/content/selected-projects";
import { selectedProjectImages, type SelectedProjectImage } from "@/content/selected-project-images";

export type Game = {
  title: string;
  url: string;
  description?: string;
  image?: SelectedProjectImage | null;
  /** False when the game's own CSP (frame-ancestors) refuses to be framed by this site. */
  embed: boolean;
};

const GAME_URLS = ["https://count-dawn.vercel.app/", "https://beat-em-pie.vercel.app/", "https://orbital-breach.vercel.app/"];
// Checked 2026-12-08 with `curl -I`: these send an enforced CSP frame-ancestors list without
// dotanv.vercel.app, so browsers refuse the iframe. Set embed: true once each game allows this site.
const FRAME_BLOCKED = new Set(GAME_URLS);

export const games: Game[] = [
  ...GAME_URLS.map((url) => {
    const p = selectedProjects.find((x) => x.url === url);
    if (!p) throw new Error(`arcade game missing from selected projects: ${url}`);
    return { title: p.title, url, description: p.description, image: selectedProjectImages[url], embed: !FRAME_BLOCKED.has(url) };
  }),
  // Not in selected-projects (no copy for it yet); its host is already an own host in public/consent.js.
  { title: "Dotkemon", url: "https://dotkemon.vercel.app/", embed: true },
];

export const GAME_ORIGINS = games.map((g) => new URL(g.url).origin);

/** Selected projects that are not arcade games: shown on the computer. */
export const deskProjects = selectedProjects.filter((p) => !games.some((g) => g.url === p.url));
