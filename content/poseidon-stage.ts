/** Only the standalone export is allowed; never accept a player URL from the query. */
export const ORBITAL_ROOM_PLAYER = "https://orbital-breach.vercel.app/";
export const POSEIDON_ITCH_PAGE = "https://dotanv.itch.io/poseidons-bubble-jam";
export const POSEIDON_STAGE_PLAYER = "https://poseidon-bubble-jam-arcade.vercel.app/";
export const POSEIDON_STAGE_PARENT = "https://dotanv-git-staging-dotanvgs-projects.vercel.app";

export function poseidonStageCspEnabled(buildEnvironment?: string, branch?: string, enabled?: string): boolean {
  return buildEnvironment === "preview" && branch === "staging" && enabled === "1";
}

export function poseidonStageOptIn(location: Pick<Location, "origin" | "search">, enabled: boolean): boolean {
  return enabled && location.origin === POSEIDON_STAGE_PARENT &&
    new URLSearchParams(location.search).get("arcade-preview") === "poseidon";
}

export function poseidonStageRosterEnabled(): boolean {
  return typeof window !== "undefined" && poseidonStageOptIn(window.location, process.env.NEXT_PUBLIC_ROOM_POSEIDON_STAGING === "1");
}
