import { roomPublicUrls } from "@/content/room-embed";
import { roomProjects, selectedProjects } from "@/content/selected-projects";
import { selectedProjectImages, type SelectedProjectImage } from "@/content/selected-project-images";
import type { Controls } from "./arcadeInput";

export type Game = {
  title: string;
  url: string;
  description?: string;
  image?: SelectedProjectImage | null;
  /** How the game is played, so the cabinet's stick and buttons mirror it. */
  controls?: Controls;
};

/** Each game's real controls (brief §3). */
const CONTROLS: Record<string, Controls> = {
  "https://count-dawn.vercel.app/": "tap",
  "https://beat-em-pie.vercel.app/": "keys",
  "https://orbital-breach.vercel.app/": "aim",
  "https://dotkemon.vercel.app/": "keys",
};

export const games: Game[] = roomPublicUrls.slice(0, 4).map((url) => {
  // Dotkemon lives only in the room (roomProjects); its host is already an own host in public/consent.js.
  const p = selectedProjects.find((x) => x.url === url) ?? roomProjects.find((x) => x.url === url);
  if (!p) throw new Error(`arcade game missing from the project lists: ${url}`);
  return { title: p.title, url, description: p.description, image: selectedProjectImages[url], controls: CONTROLS[url] };
});

export const GAME_ORIGINS = games.map((g) => new URL(g.url).origin);

/** Selected projects that are not arcade games: shown on the computer, playable in place. */
export const deskProjects = selectedProjects.filter((p) => !games.some((g) => g.url === p.url));

/** More public work on the computer. Their hosts refuse iframes, so these open in a new tab. */
export const deskLinks = roomProjects.filter((p) => !games.some((g) => g.url === p.url));
