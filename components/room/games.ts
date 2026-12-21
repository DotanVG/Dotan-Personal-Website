import { roomPublicUrls } from "@/content/room-embed";
import { ORBITAL_ROOM_PLAYER, POSEIDON_STAGE_PLAYER, WHACK_GODOT_PLAYER } from "@/content/poseidon-stage";
import { roomProjects, selectedProjects } from "@/content/selected-projects";
import { selectedProjectImages, type SelectedProjectImage } from "@/content/selected-project-images";
import type { Controls } from "./arcadeInput";

export type Game = {
  title: string;
  url: string;
  description?: string;
  image?: Omit<SelectedProjectImage, "source"> | null;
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

const poseidonGame: Game = {
  title: "Poseidon\u2019s Bubble Jam", url: POSEIDON_STAGE_PLAYER, controls: "keys",
  image: {
    src: "/projects/poseidon-arcade-cover.webp",
    width: 1200,
    height: 675,
    alt: "Pixel-art Poseidon with his golden trident under the sea",
  },
};
const poseidonRoster = games.map((g) => g.url === ORBITAL_ROOM_PLAYER ? poseidonGame : g);

/** The regular roster switches only on the flagged canonical staging site. */
export const roomPickerGames = (preview: boolean) => preview ? poseidonRoster : games;

export const GAME_ORIGINS = games.map((g) => new URL(g.url).origin);

/** Selected projects that are not arcade games: shown on the computer, playable in place. */
export const deskProjects = selectedProjects.filter((p) => !games.some((g) => g.url === p.url));

/** More public work on the computer. Their hosts refuse iframes, so these open in a new tab. */
const whackGodot = {
  title: "Whack-A-Meteor",
  description: "The rebuilt Godot browser edition: a space shooter with a 15-stage campaign, bosses, and a skill tree.",
  tags: ["Godot", "Browser game"],
  url: WHACK_GODOT_PLAYER,
  role: "Game development",
};
const poseidonDeskProjects: (Omit<(typeof selectedProjects)[number], "sourceUrl" | "schemaType"> & { sourceUrl?: string })[] = [
  ...selectedProjects.filter((p) => !poseidonRoster.some((g) => g.url === p.url)),
  whackGodot,
];
export const roomDeskProjects = (preview: boolean) => preview ? poseidonDeskProjects : deskProjects;

export const deskLinks = roomProjects.filter((p) => !games.some((g) => g.url === p.url));
