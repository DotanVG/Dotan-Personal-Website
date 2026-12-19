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
  [/^components\/room\/(?:DiscoParty\.tsx|RoomAudio\.tsx|audioManager\.ts|lava\.ts|waxMaterial\.ts|flicker\.ts)$/, ["room"]],
  [/^components\/room\/(?:ArcadePickerControls\.tsx|ArcadePlayControls\.tsx|arcadeInput\.ts|arcadeLifecycle\.ts|arcadePicker\.ts|cabinetSender\.ts|games\.ts|deskProjection\.ts|ScreenDepth\.tsx|WhiteboardMarker\.tsx|Panels\.tsx)$/, ["stations", "room"]],
  [/^app\/(?:robots|sitemap)\.ts$/, ["privacy-seo"]],
  [/^e2e\/bubble-(?:rest|scroll|tail)\.spec\.mjs$/, ["clean", "privacy-seo"]],
  [/^e2e\/popup-no-move\.spec\.mjs$/, ["clean", "privacy-seo"]],
  [/^e2e\/mode-glass\.spec\.mjs$/, ["clean", "mode"]],
  [/^e2e\/arcade-select\.spec\.mjs$/, ["stations"]],
  [/^e2e\/(?:room|room-interact)\.spec\.mjs$/, ["mode", "room", "stations"]],
  [/^e2e\/(?:analytics-loading|consent|seo)\.spec\.mjs$/, ["clean", "privacy-seo"]],
];

export function plan(paths) {
  if (!paths?.length) return { groups, reason: "No reliable changed-file list" };
  const selected = new Set(["smoke"]);
  for (const path of paths) {
    const match = routes.find(([pattern]) => pattern.test(path));
    if (!match) return { groups, reason: "At least one shared or unmapped path" };
    for (const group of match[1]) selected.add(group);
  }
  return { groups: groups.filter((group) => selected.has(group)), reason: "Mapped paths and dependencies" };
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
    // Read/diff failures must never produce a narrow plan.
  }
  const result = plan(paths);
  const report = [
    "### Browser CI impact (shadow only)",
    "",
    "**Would run:** " + result.groups.join(", "),
    "",
    "**Why:** " + result.reason + ".",
    "",
    "The existing full browser suite still runs. This report does not skip any test.",
    "",
  ].join("\n");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
}
