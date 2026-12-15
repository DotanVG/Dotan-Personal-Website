export type AiProject = {
  slug: string;
  title: string;
  description: string;
  tags: string[];
  url: string; // canonical page for the project (the repo, or the write-up)
  sourceUrl: string;
  demoUrl?: string;
  schemaType: "SoftwareSourceCode" | "TechArticle";
  language?: string;
  license?: string;
  publishedOn?: string; // TechArticle only, YYYY-MM-DD
};

export const aiProjects: AiProject[] = [
  {
    slug: "documind-ai",
    title: "DocuMind AI",
    description:
      "A document analysis app: upload PDF, DOCX or TXT files, split them into chunks and ask questions about them with OpenAI models. React, Vite and Tailwind on the front, Node.js and Express behind it. Built as a two-to-three-day follow-up to an interview home assignment.",
    tags: ["OpenAI API", "React", "Node.js", "Express"],
    url: "https://github.com/DotanVG/documind-ai",
    sourceUrl: "https://github.com/DotanVG/documind-ai",
    schemaType: "SoftwareSourceCode",
    language: "JavaScript",
    license: "https://opensource.org/licenses/MIT",
  },
  {
    slug: "video-director-skill",
    title: "Video Director skill",
    description:
      "An open-source Claude Code skill that directs and edits videos on HyperFrames: it writes the hook and a beat-by-beat plan, cuts real footage to the music, reframes to 16:9, 9:16, 1:1 and 4:5, and checks every render before delivering.",
    tags: ["Claude Code", "Agent skills", "FFmpeg", "HyperFrames"],
    url: "https://github.com/DotanVG/video-director-skill",
    sourceUrl: "https://github.com/DotanVG/video-director-skill",
    schemaType: "SoftwareSourceCode",
    language: "JavaScript",
    license: "https://opensource.org/licenses/MIT",
  },
];
