import type { Project } from "@/types";

type SelectedProject = Pick<Project, "title" | "description" | "tags"> & {
  role: string;
  url: string;
  sourceUrl: string;
  /** schema.org type used in the profile JSON-LD. */
  schemaType: "VideoGame" | "WebApplication";
};

export const selectedProjects: SelectedProject[] = [
  {
    title: "BeatEmPie",
    description:
      "A browser arcade beat 'em up where Shushki drops magical pies to fight waves of fish and whales.",
    role: "Programming, design & project management",
    tags: ["Phaser 4", "TypeScript", "Vite"],
    url: "https://beat-em-pie.vercel.app/",
    schemaType: "VideoGame",
    sourceUrl: "https://github.com/DotanVG/BeatEmPie-Phaser",
  },
  {
    title: "Orbital Breach",
    description:
      "A browser zero-gravity team shooter with rail launches, freeze pistols and enemy portals to breach.",
    role: "Development",
    tags: ["Three.js", "TypeScript", "Colyseus", "WebSocket"],
    url: "https://orbital-breach.vercel.app/",
    schemaType: "VideoGame",
    sourceUrl: "https://github.com/DotanVG/Orbital-Breach",
  },
  {
    title: "Count Dawn",
    description:
      "A reverse horde survival game where a vampire hunts the hunters and races back to his coffin before sunrise.",
    role: "Design, programming & game architecture",
    tags: ["Phaser 4", "TypeScript", "Vite"],
    url: "https://count-dawn.vercel.app/",
    schemaType: "VideoGame",
    sourceUrl: "https://github.com/DotanVG/Count-Dawn",
  },
  {
    title: "URL Metadata Fetcher",
    description:
      "A web tool for inspecting, auditing and exporting Open Graph, Twitter Card, JSON-LD and HTML metadata from public URLs.",
    role: "Full-stack development",
    tags: ["React", "Node.js", "Express", "Cheerio"],
    url: "https://react-node-url-mdata-fetch-dotanv.netlify.app/",
    schemaType: "WebApplication",
    sourceUrl: "https://github.com/DotanVG/react-node-url-metadata-fetcher",
  },
];

/**
 * More public work, shown only inside the 3D room: Dotkemon on the arcade, the rest on the
 * desk computer. Descriptions come from each project's own public page or repository.
 * Their hosts refuse iframes (itch.io, GitHub), so the computer links out to them.
 */
export type RoomProject = Pick<Project, "title" | "description" | "tags"> & {
  url: string;
  sourceUrl?: string;
  /** Crop wide key art to the 16:9 tile instead of letterboxing it. */
  cover?: boolean;
  /** Stay in the 3D room, but stay out of llms.txt and llms-full.txt. */
  noIndex?: boolean;
};

export const roomProjects: RoomProject[] = [
  {
    title: "Dotkemon",
    description: "A free 2.5D platform fighter: Choochā, Pashosh and Sūshi brawl in the browser, online with friends, with phones as controllers.",
    tags: ["Godot", "Multiplayer"],
    url: "https://dotkemon.vercel.app/",
    cover: true,
    noIndex: true,
  },
  {
    title: "KalMag Mixer",
    description: "A musical puzzle loop-platformer built in Unity for GMTK Game Jam 2025.",
    tags: ["Unity", "C#", "Game jam"],
    url: "https://dotanv.itch.io/kalmagmixer",
    sourceUrl: "https://github.com/DotanVG/KalMagMixer",
  },
  {
    title: "Whack-A-Meteor",
    description: "A Unity 2D space shooter, and the first step of Dotan's game development journey.",
    tags: ["Unity", "C#"],
    url: "https://dotanv.itch.io/whack-a-meteor",
    sourceUrl: "https://github.com/DotanVG/Whack-A-Meteor-2D-Space-Shooter",
  },
  {
    title: "Poseidon's Bubble Jam",
    description: "A PICO-8 game made for Global Game Jam 2025.",
    tags: ["PICO-8", "Game jam"],
    url: "https://dotanv.itch.io/poseidons-bubble-jam",
  },
  {
    title: "Video Director skill",
    description: "A Claude Code skill that directs and edits videos on HyperFrames: trailers, promos, social cuts and beat-synced edits.",
    tags: ["Claude Code", "AI", "Video"],
    url: "https://github.com/DotanVG/video-director-skill",
    sourceUrl: "https://github.com/DotanVG/video-director-skill",
  },
];
