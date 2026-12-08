import { roomPublicUrls } from "@/content/room-embed";
import { selectedProjects } from "@/content/selected-projects";
import { selectedProjectImages, type SelectedProjectImage } from "@/content/selected-project-images";

export type Game = {
  title: string;
  url: string;
  description?: string;
  image?: SelectedProjectImage | null;
};

const GAME_URLS = roomPublicUrls.slice(0, 3);

export const games: Game[] = [
  ...GAME_URLS.map((url) => {
    const p = selectedProjects.find((x) => x.url === url);
    if (!p) throw new Error(`arcade game missing from selected projects: ${url}`);
    return { title: p.title, url, description: p.description, image: selectedProjectImages[url] };
  }),
  // Not in selected-projects (no copy for it yet); its host is already an own host in public/consent.js.
  { title: "Dotkemon", url: roomPublicUrls[3] },
];

export const GAME_ORIGINS = games.map((g) => new URL(g.url).origin);

/** Selected projects that are not arcade games: shown on the computer. */
export const deskProjects = selectedProjects.filter((p) => !games.some((g) => g.url === p.url));
