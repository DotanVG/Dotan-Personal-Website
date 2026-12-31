import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import sitemap from "../app/sitemap";
import { aiProjects } from "../content/ai-projects";
import { lastContentChange, profileJsonLd, site } from "../content/site";
import { selectedProjects } from "../content/selected-projects";
import { roomGuide } from "../content/room-guide";

test("sitemap reflects separate editorial updates for home and guide", () => {
  assert.equal(lastContentChange, "2026-12-28");
  assert.deepEqual(sitemap(), [
    { url: site.url, lastModified: lastContentChange },
    { url: new URL(roomGuide.path, site.url).href, lastModified: "2026-12-31" },
  ]);
});

test("only the homepage renders the profile graph and its editorial date", () => {
  assert.doesNotMatch(readFileSync("app/layout.tsx", "utf8"), /profileJsonLd|lastContentChange/);
  assert.doesNotMatch(readFileSync("app/inception/page.tsx", "utf8"), /profileJsonLd|\.\.\/page"/);
  assert.match(readFileSync("app/page.tsx", "utf8"), /JSON\.stringify\(profileJsonLd\)/);
});

test("profile graph links the page to a stable person ID and absolute portrait", () => {
  const graph = JSON.parse(JSON.stringify(profileJsonLd));
  assert.equal(graph["@context"], "https://schema.org");
  const person = graph["@graph"].find((node: Record<string, unknown>) => node["@type"] === "Person");
  const page = graph["@graph"].find((node: Record<string, unknown>) => node["@type"] === "ProfilePage");
  assert.equal(person["@id"], `${site.url}/#person`);
  assert.equal(person.image, `${site.url}/images/avatar.jpg`);
  assert.equal(page.url, site.url);
  assert.deepEqual(page.mainEntity, { "@id": person["@id"] });
  assert.equal(page.dateModified, lastContentChange);
});

test("profile graph credits only the featured projects to the person", () => {
  const graph = JSON.parse(JSON.stringify(profileJsonLd))["@graph"] as Record<string, unknown>[];
  const website = graph.find((node) => node["@type"] === "WebSite");
  assert.deepEqual(website?.author, { "@id": `${site.url}/#person` });
  const works = graph.filter((node) => node["@type"] === "VideoGame" || node["@type"] === "WebApplication");
  assert.deepEqual(works.map((w) => w.url), selectedProjects.map((p) => p.url));
  for (const w of works) assert.deepEqual(w.author, { "@id": `${site.url}/#person` });
  const person = graph.find((node) => node["@type"] === "Person");
  assert.deepEqual(person?.jobTitle, ["AI Ops Specialist"]);
  assert.ok((person?.hasOccupation as { name: string }[]).some((o) => o.name === "AI Builder"));
  assert.ok((person?.knowsAbout as string[]).includes("AI agents"));
  for (const project of aiProjects) {
    const node = graph.find((n) => n["@id"] === `${site.url}/#${project.slug}`);
    assert.ok(node, `missing graph node for ${project.slug}`);
    assert.equal(node["@type"], project.schemaType);
    assert.deepEqual(node.author, { "@id": `${site.url}/#person` });
  }
  assert.equal(JSON.stringify(graph).includes("dotkemon"), false);
});

test("Netlify preserves verification before the forced permanent catch-all", () => {
  const config = readFileSync("netlify.toml", "utf8");
  const [build, verification, redirect] = config.split("[[redirects]]");
  assert.match(build, /publish\s*=\s*"\."/);
  assert.doesNotMatch(build, /command\s*=/);
  assert.match(verification, /from\s*=\s*"\/googlec37322bd49de680d\.html"/);
  assert.match(verification, /to\s*=\s*"\/googlec37322bd49de680d\.html"/);
  assert.match(verification, /status\s*=\s*200/);
  assert.match(redirect, /from\s*=\s*"\/\*"/);
  assert.match(redirect, /to\s*=\s*"https:\/\/dotanv\.vercel\.app\/:splat"/);
  assert.match(redirect, /status\s*=\s*301/);
  assert.match(redirect, /force\s*=\s*true/);
  assert.ok(readFileSync("googlec37322bd49de680d.html", "utf8").includes("googlec37322bd49de680d.html"));
});

test("the room guide describes the site as a playable portfolio", () => {
  assert.match(roomGuide.description, /interactive 3D playable portfolio/);
});
