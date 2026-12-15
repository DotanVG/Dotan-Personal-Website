import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aiProjects } from "@/content/ai-projects";
import { education } from "@/content/education";
import { experience } from "@/content/experience";
import { roomProjects, selectedProjects } from "@/content/selected-projects";
import { profileJsonLd, site } from "@/content/site";
import { llmsFull } from "@/lib/llmsFull";

test("llms-full.txt carries every content entry, verbatim, and nothing undefined", () => {
  const text = llmsFull();
  assert.ok(text.startsWith(`# ${site.fullName}\n`));
  const must = [
    ...site.bio,
    ...experience.flatMap((e) => [e.company, e.role, e.start, e.end, ...e.bullets]),
    ...education.flatMap((e) => [e.school, e.degree, e.start, ...e.bullets]),
    ...selectedProjects.flatMap((p) => [p.title, p.description, p.url, p.sourceUrl]),
    ...roomProjects.filter((p) => !p.noIndex).flatMap((p) => [p.title, p.description, p.url]),
    ...aiProjects.flatMap((p) => [p.title, p.description, p.url]),
  ];
  for (const s of must) assert.ok(text.includes(s), `missing: ${s}`);
  assert.doesNotMatch(text, /undefined|null/);
});

test("llms-full.txt is a static route and llms.txt links it, with no trace of the old city", () => {
  assert.match(readFileSync("app/llms-full.txt/route.ts", "utf8"), /force-static/);
  const llms = readFileSync("public/llms.txt", "utf8");
  assert.match(llms, /https:\/\/dotanv\.vercel\.app\/llms-full\.txt/);
  assert.doesNotMatch(llms, /city|driv/i);
  for (const p of roomProjects.filter((p) => !p.noIndex)) assert.ok(llms.includes(p.url), `llms.txt lists ${p.title}`);
  for (const p of aiProjects) assert.ok(llms.includes(p.url), `llms.txt lists ${p.title}`);
  assert.match(llms, /AI engineering/);
  assert.match(llmsFull(), /## AI engineering/);
  assert.equal(llmsFull().toLowerCase().includes("dotkemon"), false);
  assert.doesNotMatch(llms, /dotkemon/i);
});

test("Person JSON-LD is valid JSON and its employer and schools come from content", () => {
  const graph = JSON.parse(JSON.stringify(profileJsonLd));
  const person = graph["@graph"].find((n: Record<string, unknown>) => n["@type"] === "Person");
  assert.deepEqual(
    person.worksFor.map((o: { name: string }) => o.name),
    experience.filter((e) => e.current).map((e) => e.company),
  );
  assert.deepEqual(
    person.alumniOf.map((o: { name: string }) => o.name),
    education.map((e) => e.school),
  );
  for (const o of [...person.worksFor, ...person.alumniOf]) assert.ok(["Organization", "EducationalOrganization"].includes(o["@type"]));
});
