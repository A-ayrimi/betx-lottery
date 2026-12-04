import type { AppState, RoundState } from "./types";

export type NonLiveRoundSource = "demo" | "preview";

const NON_LIVE_SEED_HASHES = {
  demo: "DEMO-ONLY",
  preview: "PREVIEW-ONLY",
} as const;

export function isSyntheticNonLiveRound(
  round: Pick<RoundState, "seedHash"> | null | undefined,
): boolean {
  return round?.seedHash === NON_LIVE_SEED_HASHES.demo ||
    round?.seedHash === NON_LIVE_SEED_HASHES.preview;
}

export function selectNonLiveRound(
  state: Pick<AppState, "round" | "demoTierRounds"> | null | undefined,
  tierCode: string,
  source: NonLiveRoundSource,
): RoundState | null {
  const expectedSeedHash = NON_LIVE_SEED_HASHES[source];
  const matchesSource = (round: RoundState | null | undefined): round is RoundState =>
    Boolean(round && round.tierCode === tierCode && round.seedHash === expectedSeedHash);

  const tierRound = state?.demoTierRounds?.[tierCode];
  if (matchesSource(tierRound)) return tierRound;

  const activeRound = state?.round;
  return matchesSource(activeRound) ? activeRound : null;
}
