import { test } from "node:test";
import assert from "node:assert/strict";
import { parseContributions, topRepos } from "./fetch-github";
import { githubProfile } from "@/content/github-profile";

function calendarHtml(days: number) {
  const start = Date.UTC(2025, 11, 7);
  let html = "<table>";
  for (let i = 0; i < days; i++) {
    const date = new Date(start + i * 864e5).toISOString().slice(0, 10);
    const n = i % 5 === 0 ? 0 : i % 7;
    html += `<td tabindex="0" data-date="${date}" id="day-${i}" data-level="${Math.min(4, n)}" class="ContributionCalendar-day"></td>`;
    html += `<tool-tip for="day-${i}" class="sr-only">${n ? `${n === 1 ? "1 contribution" : `${n.toLocaleString("en")} contributions`}` : "No contributions"} on ${date}.</tool-tip>`;
  }
  return html + "</table>";
}

test("parseContributions reads every day's level and count from GitHub's calendar fragment", () => {
  const cal = parseContributions(calendarHtml(371));
  assert.ok(cal);
  assert.equal(cal.start, "2025-12-07");
  assert.equal(cal.counts.length, 371);
  assert.equal(cal.levels.length, 371);
  assert.equal(cal.total, cal.counts.reduce((a, b) => a + b, 0));
  assert.equal(cal.counts[1], 1);
  assert.equal(cal.counts[5], 0);
  assert.equal(parseContributions("<html>rate limited</html>"), null, "anything else keeps the snapshot");
});

test("topRepos keeps original public repos, most starred first", () => {
  const r = (name: string, stars: number, extra = {}) => ({ name, description: null, language: "TypeScript", stargazers_count: stars, pushed_at: "2026-01-01T00:00:00Z", html_url: `https://github.com/DotanVG/${name}`, homepage: "javascript:alert(1)", fork: false, archived: false, private: false, ...extra });
  const top = topRepos([r("a", 1), r("b", 5), r("fork", 9, { fork: true }), r("DotanVG", 9), r("old", 9, { archived: true })], "DotanVG");
  assert.deepEqual(top.map((x) => x.name), ["b", "a"]);
  assert.equal(top[0].homepage, null, "only https homepages are linked");
});

test("the committed GitHub snapshot is complete enough to render", () => {
  assert.equal(githubProfile.login, "DotanVG");
  assert.ok(githubProfile.repos.length >= 3);
  assert.ok(githubProfile.calendar.counts.length >= 360);
  assert.equal(new Date(githubProfile.calendar.start + "T00:00:00Z").getUTCDay(), 0, "the calendar starts on a Sunday");
  for (const repo of githubProfile.repos) assert.match(repo.url, /^https:\/\/github\.com\/DotanVG\//);
});
