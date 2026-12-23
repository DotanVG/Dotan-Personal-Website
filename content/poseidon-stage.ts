/** Only the standalone export is allowed; never accept a player URL from the query. */
export const WHACK_GODOT_PLAYER = "https://whack-a-meteor-godot.vercel.app/";
export const WHACK_UNITY_PAGE = "https://dotanv.itch.io/whack-a-meteor";
export const ORBITAL_ROOM_PLAYER = "https://orbital-breach.vercel.app/";
export const POSEIDON_ITCH_PAGE = "https://dotanv.itch.io/poseidons-bubble-jam";
export const POSEIDON_STAGE_PLAYER = "https://poseidon-bubble-jam-arcade.vercel.app/";
export const POSEIDON_STAGE_PARENT = "https://dotanv-git-staging-dotanvgs-projects.vercel.app";

export const ROOM_PRODUCTION_PARENT = "https://dotanv.vercel.app";

/** The bundle and CSP share the exact parent selected at build time. */
export function extendedRoomParent(buildEnvironment?: string, branch?: string, enabled?: string): string {
  if (buildEnvironment === "production") return ROOM_PRODUCTION_PARENT;
  return buildEnvironment === "preview" && branch === "staging" && enabled === "1" ? POSEIDON_STAGE_PARENT : "";
}

export function extendedRoomRoster(location: Pick<Location, "origin">, buildParent: string): boolean {
  return buildParent !== "" && location.origin === buildParent;
}

export function extendedRoomRosterEnabled(): boolean {
  return typeof window !== "undefined" && extendedRoomRoster(window.location, process.env.NEXT_PUBLIC_EXTENDED_ROOM_PARENT ?? "");
}
