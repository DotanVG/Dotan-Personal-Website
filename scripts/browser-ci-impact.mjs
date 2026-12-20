import { execFileSync } from "node:child_process";
import { readFileSync, appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const groups = ["smoke", "clean", "mode", "room", "stations", "privacy-seo"];
const routes = [
  [/^components\/clean\/MiniDotan(?:\.module\.css|\.tsx)$/, ["clean", "mode", "privacy-seo"]],
  [/^components\/clean\/(?:Nav|Hero|Footer)\.tsx$/, ["clean", "mode", "privacy-seo"]],
  [/^components\/clean\/(?:Contact|ContactForm|PrivacySettingsButton)\.tsx$/, ["clean", "privacy-seo"]],
  [/^components\/clean\/(?:About|AiWork|EducationTimeline|ExperienceTimeline|TimelineItem|Projects)\.tsx$/, ["clean", "privacy-seo"]],
  [/^components\/mode\/(?:ModeRouter|ModeToggle)\.tsx$/, ["clean", "mode", "room", "stations", "privacy-seo"]],
  [/^components\/room\/RoomAudio\.tsx$/, ["mode", "room"]],
  [/^components\/room\/games\.ts$/, ["room", "stations", "privacy-seo"]],
  [/^components\/room\/(?:DiscoParty\.tsx|audioManager\.ts|lava\.ts|waxMaterial\.ts|flicker\.ts)$/, ["room"]],
  [/^components\/room\/(?:ArcadePickerControls\.tsx|ArcadePlayControls\.tsx|arcadeInput\.ts|arcadeLifecycle\.ts|arcadePicker\.ts|cabinetSender\.ts|deskProjection\.ts|ScreenDepth\.tsx|WhiteboardMarker\.tsx|Panels\.tsx)$/, ["stations", "room"]],
  [/^app\/(?:robots|sitemap)\.ts$/, ["privacy-seo"]],
  [/^e2e\/bubble-(?:rest|scroll|tail)\.spec\.mjs$/, ["clean", "privacy-seo"]],
  [/^e2e\/popup-no-move\.spec\.mjs$/, ["clean", "privacy-seo"]],
  [/^e2e\/mode-glass\.spec\.mjs$/, ["clean", "mode"]],
  [/^e2e\/arcade-select\.spec\.mjs$/, ["stations"]],
  [/^e2e\/(?:room|room-interact)\.spec\.mjs$/, ["mode", "room", "stations"]],
  [/^e2e\/(?:analytics-loading|consent|seo)\.spec\.mjs$/, ["clean", "privacy-seo"]],
];

export function plan(paths) {
  if (!paths?.length) return { groups, reason: "No reliable changed-file list", files: [] };
  const selected = new Set(["smoke"]);
  const files = [...new Set(paths)].map((path) => ({
    path,
    match: routes.find(([pattern]) => pattern.test(path))?.[1] ?? null,
  }));
  for (const file of files) {
    for (const group of file.match ?? []) selected.add(group);
  }
  const fallback = files.some((file) => !file.match);
  return {
    groups: fallback ? groups : groups.filter((group) => selected.has(group)),
    reason: fallback ? "At least one shared or unmapped path" : "Mapped paths and dependencies",
    files,
  };
}

export function formatReport(result) {
  // Prioritize the paths that triggered full fallback. Treat all paths as untrusted text.
  const sorted = [...result.files].sort((a, b) => Number(!!a.match) - Number(!!b.match));
  return [
    "### Browser CI impact (shadow only)",
    "",
    "**Would run:** " + result.groups.join(", "),
    "",
    "**Why:** " + result.reason + ".",
    "",
    ...sorted.slice(0, 10).map(({path, match}) =>
      "    " + JSON.stringify(path.slice(0, 240)).replace(/[<>&:]/g, (ch) =>
        "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0")) +
      " -> " + (match ? match.join(", ") : "full coverage (unmapped/shared)")),
    ...(sorted.length > 10 ? ["    " + (sorted.length - 10) + " more changed paths not displayed"] : []),
    "",
    "The existing full browser suite still runs. This report does not skip any test.",
    "",
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let paths = [];
  try {
    const { pull_request: pr } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    const { sha: base } = pr.base;
    const { sha: head } = pr.head;
    if (![base, head].every((sha) => /^[a-f0-9]{40}$/.test(sha))) throw new Error("Invalid PR range");
    // Disable rename detection so both sides of a rename are classified.
    paths = execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", base + "..." + head, "--"], {
      encoding: "utf8",
    }).split("\0").filter(Boolean);
  } catch {
    // Report a bounded warning without echoing external data or the Git error.
    console.warn("Browser CI impact: could not read the PR diff; recommending all groups.");
  }
  const report = formatReport(plan(paths));
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
}
