import { combine } from "./scoring";
import { type Candidate, exclusionReason, type StrategyConfig } from "./strategy";

export type BatchPick = {
  organizationId: string;
  reason: "exploration" | "follow_up";
  observedFit: number | null;
  coverage: number;
  rankingScore: number | null;
};
export type Batch = {
  considered: number;
  eligible: number;
  exclusions: { reason: string; count: number }[];
  picks: BatchPick[];
};

/**
 * Exploration takes organizations no batch of this strategy has shown before. Follow-up brings back ones
 * it has, where evidence is still thin enough that research could change the answer.
 */
export function selectBatch(
  candidates: Candidate[],
  config: StrategyConfig,
  shownBefore: ReadonlySet<string>,
): Batch {
  const reasons = new Map<string, number>();
  const pool: (BatchPick & { name: string })[] = [];
  for (const c of candidates) {
    const fit = combine(c.dimensions, config.weights, c.disposition);
    const reason = exclusionReason(c, config, fit.coverage);
    if (reason) {
      reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      continue;
    }
    pool.push({
      organizationId: c.id,
      name: c.name,
      reason: shownBefore.has(c.id) ? "follow_up" : "exploration",
      ...fit,
    });
  }
  const rank = (a: (typeof pool)[number], b: (typeof pool)[number]) =>
    (b.rankingScore ?? -1) - (a.rankingScore ?? -1) || a.name.localeCompare(b.name);
  const fresh = pool.filter((p) => p.reason === "exploration").sort(rank);
  const seen = pool.filter((p) => p.reason === "follow_up" && p.coverage < 100).sort(rank);
  const wanted = Math.round(config.batchSize * config.explorationShare);
  const followUps = Math.min(seen.length, config.batchSize - Math.min(wanted, fresh.length));
  const picked = [
    ...fresh.slice(0, config.batchSize - followUps),
    ...seen.slice(0, followUps),
  ].sort(rank);
  return {
    considered: candidates.length,
    eligible: pool.length,
    exclusions: [...reasons]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
    picks: picked.map(({ name: _name, ...p }) => p),
  };
}
