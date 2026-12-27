// Public game embeds are the default in every environment. Protected deployment previews
// cannot be framed reliably; an explicitly enabled Preview build can use vetted alternatives.
import { POSEIDON_STAGE_PARENT, POSEIDON_STAGE_PLAYER, WHACK_GODOT_PLAYER } from "./poseidon-stage";

const DOTKEMON = "https://dotkemon.vercel.app/";
const DOTKEMON_STAGING = "https://dotkemon-git-staging-dotanvgs-projects.vercel.app/";
export function dotkemonStagingParent(environment?: string, branch?: string): string {
  return environment === "preview" && branch === "staging" ? POSEIDON_STAGE_PARENT : "";
}
const dotkemonCabinetLaunch = (base: string): string | undefined => {
  // Deploy the dedicated route on the matched staging pair before switching production.
  if (base === DOTKEMON_STAGING) return base + "?mode=arcade";
  if (base === DOTKEMON) return base + "?arcade=1";
  return undefined;
};
const teamSuffix = "-dotanvgs-projects.vercel.app";
const overrides = () => ({
  "count-dawn": process.env.NEXT_PUBLIC_ROOM_COUNT_DAWN,
  "beat-em-pie": process.env.NEXT_PUBLIC_ROOM_BEAT_EM_PIE,
  "orbital-breach": process.env.NEXT_PUBLIC_ROOM_ORBITAL_BREACH,
});

export function frameUrl(publicUrl: string, buildEnvironment = process.env.NEXT_PUBLIC_VERCEL_ENV): string {
  const name = new URL(publicUrl).hostname.replace(/\.vercel\.app$/, "") as keyof ReturnType<typeof overrides>;
  const isPreview = buildEnvironment === "preview";
  const raw = isPreview && process.env.NEXT_PUBLIC_ROOM_USE_PREVIEW_GAMES === "1" ? overrides()[name] : undefined;
  if (!raw) return publicUrl;
  const u = new URL(raw);
  const label = u.hostname.slice(0, -teamSuffix.length);
  // Vercel truncates project prefixes on some generated deployment URLs.
  const prefix = name === "beat-em-pie" ? "beat-em" : name === "orbital-breach" ? "orbital" : name;
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.pathname !== "/" || u.search || u.hash ||
      !u.hostname.endsWith(teamSuffix) || (!label.startsWith(name + "-") && !label.startsWith(prefix + "-")) || !/^[a-z0-9-]+$/.test(label)) {
    throw new Error("Invalid room preview origin for " + name);
  }
  return u.href;
}

const cabinetLabels = new Map<string, readonly [string, string, string, string]>([
  [DOTKEMON, ["Attack / confirm", "Special / cancel", "Jump / confirm", "Shield / start"]],
  [POSEIDON_STAGE_PLAYER, ["Start / Z", "Charge / X", "Start / Z (button 3)", "Charge / X (button 4)"]],
  ["https://count-dawn.vercel.app/", ["Strike", "Dash", "Ultimate", "Strike (button 4)"]],
  ["https://beat-em-pie.vercel.app/", ["Play / drop pie", "Dash", "Cycle pie", "Play / drop pie (button 4)"]],
]);

export function roomCabinetActions(publicUrl: string, playerUrl?: string) {
  if (publicUrl === DOTKEMON && playerUrl !== undefined &&
      playerUrl !== dotkemonCabinetLaunch(DOTKEMON) && playerUrl !== dotkemonCabinetLaunch(DOTKEMON_STAGING)) return undefined;
  return cabinetLabels.get(publicUrl);
}

/** Preserve physical bits for feedback and fold aliases only for the receiving game. */
export function roomCabinetWireButtons(publicUrl: string, physical: number): number {
  if (publicUrl === POSEIDON_STAGE_PLAYER || publicUrl === DOTKEMON) return physical;
  return (physical & 7) | ((physical & 8) >>> 3);
}

/** Only the cabinet launches supported arcade modes; normal links stay canonical. */
export function roomPlayerUrl(publicUrl: string, buildEnvironment = process.env.NEXT_PUBLIC_VERCEL_ENV,
  parentOrigin = typeof window === "undefined" ? "" : window.location.origin,
  stagingParent = process.env.NEXT_PUBLIC_DOTKEMON_STAGING_PARENT ?? ""): string {
  if (publicUrl === POSEIDON_STAGE_PLAYER) return publicUrl;
  const src = frameUrl(publicUrl, buildEnvironment);
  if (publicUrl === DOTKEMON) {
    const matched = buildEnvironment === "preview" && stagingParent === POSEIDON_STAGE_PARENT && parentOrigin === stagingParent;
    return dotkemonCabinetLaunch(matched ? DOTKEMON_STAGING : DOTKEMON) ?? DOTKEMON;
  }
  const cabinet = roomCabinetActions(publicUrl);
  if (!cabinet && publicUrl !== "https://orbital-breach.vercel.app/") return src;
  const launch = new URL(src);
  if (cabinet) launch.searchParams.set("cabinet", "1");
  else launch.searchParams.set("mode", "arcade");
  return launch.href;
}

export const roomPublicUrls = [
  "https://count-dawn.vercel.app/",
  "https://beat-em-pie.vercel.app/",
  "https://orbital-breach.vercel.app/",
  DOTKEMON,
  "https://react-node-url-mdata-fetch-dotanv.netlify.app/",
] as const;

export const roomFrameOrigins = (buildEnvironment?: string, extendedRoster = false, dotkemonStage = false) => [...new Set([
  ...roomPublicUrls.flatMap((url) => [new URL(url).origin, new URL(frameUrl(url, buildEnvironment)).origin]),
  ...(buildEnvironment === "preview" && dotkemonStage ? [new URL(DOTKEMON_STAGING).origin] : []),
  ...(extendedRoster ? [new URL(POSEIDON_STAGE_PLAYER).origin, new URL(WHACK_GODOT_PLAYER).origin] : []),
])];
