import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aiProjects } from "@/content/ai-projects";
import { selectedProjects } from "@/content/selected-projects";
import { featuredDesktopColumns } from "@/lib/featuredGrid";

test("selected projects use only the approved public sources and HTTPS links", () => {
  assert.deepEqual(
    selectedProjects.map((project) => project.sourceUrl),
    [
      "https://github.com/DotanVG/BeatEmPie-Phaser",
      "https://github.com/DotanVG/Orbital-Breach",
      "https://github.com/DotanVG/Count-Dawn",
      "https://github.com/DotanVG/react-node-url-metadata-fetcher",
    ],
  );
  for (const project of selectedProjects) {
    for (const url of [project.url, project.sourceUrl]) {
      assert.equal(new URL(url).protocol, "https:");
    }
    assert.ok(project.title && project.description && project.role && project.tags.length);
  }
});

test("the clean page mounts projects and its Hero CTA and navigation reach them", () => {
  const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  assert.match(source("../components/clean/Hero.tsx"), /<Button href="#projects"[^>]*>\s*See my work/);
  assert.match(source("../components/clean/Nav.tsx"), /href: "#projects", label: "Projects"/);
  assert.match(source("../app/Portfolio.tsx"), /<About\s*\/>\s*<Projects\s*\/>\s*<ExperienceTimeline\s*\/>/);
  assert.doesNotMatch(source("../app/Portfolio.tsx"), /<AiWork\b/);
  assert.doesNotMatch(source("../components/clean/Nav.tsx"), /href: "#ai"/);
  const section = source("../components/clean/Projects.tsx");
  assert.doesNotMatch(section, /["']use client["']/);
  assert.match(section, /<section\s+id="projects"/);
  assert.match(section, /<h2[\s\S]*?>\s*Selected projects/);
  assert.match(section, /<article[\s\S]*?<h3/);
});

test("featured project cards are image-forward links to the live project, with local previews or a fallback", () => {
  const section = readFileSync(new URL("../components/clean/Projects.tsx", import.meta.url), "utf8");
  assert.match(section, /grid-cols-1/);
  assert.match(section, /md:grid-cols-2/);
  assert.match(section, /featuredDesktopColumns/);
  assert.match(section, /aspect-video/);
  assert.doesNotMatch(section, /line-clamp|truncate/);
  assert.match(section, /selectedProjectImages/);
  assert.match(section, /href=\{project\.url\}/);
  assert.match(section, /via-accent-glow/);
  assert.match(section, /desktopColumns === 2/);
  assert.match(section, /\(min-width: 768px\) 45vw, 100vw/);
  assert.match(section, /\(min-width: 1024px\) 30vw, \(min-width: 768px\) 45vw, 100vw/);
});

test("AI project URLs are HTTPS and sources are DotanVG GitHub repos", () => {
  assert.ok(aiProjects.length > 0);
  for (const project of aiProjects) {
    assert.equal(new URL(project.url).protocol, "https:");
    assert.match(project.sourceUrl, /^https:\/\/github\.com\/DotanVG\/[^/]+$/);
    assert.equal(project.demoUrl, undefined);
    assert.notEqual(project.slug, "agent-team-playbook");
  }
});

test("featuredDesktopColumns uses two desktop columns for four projects, three when divisible by three", () => {
  assert.equal(featuredDesktopColumns(4), 2);
  assert.equal(featuredDesktopColumns(2), 2);
  assert.equal(featuredDesktopColumns(8), 2);
  assert.equal(featuredDesktopColumns(3), 3);
  assert.equal(featuredDesktopColumns(6), 3);
  assert.equal(featuredDesktopColumns(5), 3);
  assert.equal(selectedProjects.length, 4);
  assert.equal(featuredDesktopColumns(selectedProjects.length), 2);
});
