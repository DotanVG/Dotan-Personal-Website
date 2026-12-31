import { aiProjects } from "@/content/ai-projects";
import { education } from "@/content/education";
import { experience } from "@/content/experience";
import { roomProjects, selectedProjects } from "@/content/selected-projects";
import { roomGuide } from "@/content/room-guide";
import { guideLastModified, lastContentChange, site } from "@/content/site";

const years = (start: string, end: string) => (start === end ? start : `${start}–${end}`);

/** Full portfolio text for language models, built only from content/* so it never drifts from the page. */
export function llmsFull(): string {
  const lines = [
    `# ${site.fullName}`,
    "",
    `> ${site.tagline}. Based in ${site.location}. Portfolio: ${site.url}`,
    "",
    `Last content update: ${[lastContentChange, guideLastModified].sort().at(-1)}`,
    "",
    "## About",
    "",
    ...site.roles.map((r) => `- ${r}`),
    "",
    "Key facts: Based in Israel. Works in TypeScript, Phaser, Three.js, React, Next.js, Node.js. Builds browser games and AI agent tooling.",
    "",
    ...site.bio.flatMap((p) => [p, ""]),
    "## Experience",
    "",
  ];
  for (const e of experience) {
    lines.push(`### ${e.role}, ${e.company} (${years(e.start, e.end)})`, "");
    if (e.companyUrl) lines.push(`Company site: ${e.companyUrl}`, "");
    if (e.blurb) lines.push(e.blurb, "");
    lines.push(...e.bullets.map((b) => `- ${b}`), "");
  }
  lines.push("## Education", "");
  for (const e of education) {
    lines.push(`### ${e.degree}, ${e.school} (${years(e.start, e.end)})`, "");
    if (e.blurb) lines.push(e.blurb, "");
    lines.push(...e.bullets.map((b) => `- ${b}`), "");
  }
  lines.push("## Selected projects", "");
  for (const p of selectedProjects) {
    lines.push(`### ${p.title}`, "", p.description, "", `- Role: ${p.role}`, `- Stack: ${p.tags.join(", ")}`, `- Live: ${p.url}`, `- Source: ${p.sourceUrl}`, "");
  }
  lines.push("## More projects", "");
  for (const p of roomProjects.filter((p) => !p.noIndex && !aiProjects.some((ai) => ai.url === p.url))) {
    lines.push(`### ${p.title}`, "", p.description, "", `- Stack: ${p.tags.join(", ")}`, `- Link: ${p.url}`);
    if (p.sourceUrl && p.sourceUrl !== p.url) lines.push(`- Source: ${p.sourceUrl}`);
    lines.push("");
  }
  lines.push("## AI engineering", "");
  for (const p of aiProjects) {
    lines.push(
      `### ${p.title}`,
      "",
      p.description,
      "",
      `- Stack: ${p.tags.join(", ")}`,
      ...(p.sourceUrl !== p.url ? [`- Source: ${p.sourceUrl}`] : []),
      `- Link: ${p.url}`,
      "",
    );
  }
  lines.push(
    "## Man Cave room guide",
    "",
    `- Text guide: ${new URL(roomGuide.path, site.url).href}`,
    ...roomGuide.stations.map(({ name, description }) => `- ${name}: ${description}`),
    ...roomGuide.controls.map(({ name, text }) => `- ${name}: ${text}`),
    "",
    "Spoiler-light hints:",
    ...roomGuide.hints.map((hint) => `- ${hint}`),
    "",
    "## Links",
    "",
    `- Portfolio: ${site.url}`,
    `- 3D room version of the portfolio: ${site.url}/?mode=explore`,
    `- LinkedIn: ${site.social.linkedin}`,
    `- GitHub: ${site.social.github}`,
    `- itch.io: ${site.social.itch}`,
    `- Email: ${site.email}`,
    "",
  );
  return lines.join("\n");
}
