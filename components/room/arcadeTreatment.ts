/** Staging-only A/B for the cabinet surface; never enable on production or random previews. */
export function canCompareArcadeTreatment(hostname: string): boolean {
  return hostname === "dotanv-git-staging-dotanvgs-projects.vercel.app" || hostname === "localhost" || hostname === "127.0.0.1";
}
