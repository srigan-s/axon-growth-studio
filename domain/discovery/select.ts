/**
 * Deterministic discovery selection (Block H2). Pure: no database, no clock (callers pass `now`),
 * no model. The same candidates, strategy and state always give the same batch.
 *
 * Concepts kept apart:
 *  - hard eligibility filters  -> `passesFilters` (strategy)
 *  - ranking                   -> the shared qualification comparator (D48): fit, coverage, ACO ID
 *  - research priority         -> exploration needs never-researched accounts; follow-up needs research
 *  - review decisions          -> dismissed accounts are never selected; saved/escalated are not "new"
 */

import type { QualSummary } from "../qualification/assemble";
import { formatInt, formatUsdCompact } from "../qualification/format";
import { meetsScaleFilter } from "../qualification/policy";
import { compareQualification } from "../qualification/score";
import { type Freshness, type ResearchTrace, researchFreshness } from "./freshness";
import type { ReviewState } from "./review";
import { allocationOf, type Strategy, scaleTierLabel } from "./strategy";

export type Candidate = {
  /** Stable identity used by callers (Convex id live, ACO ID in the preview). */
  key: string;
  externalId: string;
  name: string;
  rosterStatus: "active" | "historical_only";
  states: string[];
  track: "basic" | "enhanced" | "unknown";
  q: QualSummary;
  research: ResearchTrace;
  review: ReviewState;
  /** When the current review state was set (ms), for follow-up bookkeeping. */
  reviewChangedAt: number | null;
  /** Surfaced in any earlier discovery batch. */
  surfacedBefore: boolean;
  /** Already surfaced as a follow-up since its latest escalation or research completion. */
  followUpSurfaced: boolean;
};

export type Category = "exploration" | "follow_up";

export type SelectionSnapshot = {
  observedFit: number | null;
  coverage: number;
  lowerBound: number;
  upperBound: number;
  nAb: number | null;
  scaleTier: number | null;
  financial: QualSummary["financial"];
  earnSaveLoss: number | null;
  differentiators: string[];
  track: Candidate["track"];
  states: string[];
  freshness: Freshness["kind"];
};

export type SelectedItem = {
  key: string;
  externalId: string;
  name: string;
  rank: number;
  category: Category;
  rationale: string[];
  unknowns: string[];
  snapshot: SelectionSnapshot;
};

export type SelectionResult = {
  items: SelectedItem[];
  requested: number;
  allocation: { exploration: number; followUp: number };
  /** Eligible candidates found per pool (before the batch limit). */
  eligible: { exploration: number; followUp: number };
  /** Items actually returned per category after redistribution. */
  filled: { exploration: number; followUp: number };
  /** Follow-up slots with no candidate, given to exploration. */
  redistributed: number;
  /** Strategy-eligible active organizations, ignoring review and research state. */
  matchingStrategy: number;
  notes: string[];
};

/** Hard eligibility: active on the roster and every configured strategy criterion. */
export function passesFilters(c: Candidate, s: Strategy): boolean {
  if (c.rosterStatus !== "active") return false;
  if (s.states.length > 0 && !c.states.some((st) => s.states.includes(st))) return false;
  if (s.track !== "any" && c.track !== s.track) return false;
  if (!meetsScaleFilter(c.q.scale.nAb, s.minScaleTier)) return false;
  if (s.requireEarnedSavings && c.q.financial !== "earned_payments") return false;
  if (s.requireDifferentiatedVbc && c.q.vbc.differentiators.length === 0) return false;
  return true;
}

/**
 * Ranking. The policy's conservative lower bound (numerator) and coverage come first, exactly as in
 * the directory. Ties are broken by data, not the alphabet: larger assigned population, then larger
 * earned savings, then ACO ID. Not a conversion or purchase-likelihood model.
 */
export function compareCandidates(a: Candidate, b: Candidate): number {
  return compareQualification(
    { externalId: a.externalId, q: a.q },
    { externalId: b.externalId, q: b.q },
  );
}

function rationaleOf(c: Candidate, s: Strategy, category: Category, fresh: Freshness): string[] {
  const out: string[] = [];
  const { q } = c;
  if (q.scale.nAb !== null) {
    out.push(
      `${formatInt(q.scale.nAb)} assigned beneficiaries (PY2024)${
        s.minScaleTier > 0 ? `; meets ${scaleTierLabel(s.minScaleTier).toLowerCase()}` : ""
      }`,
    );
  }
  if (q.financial === "earned_payments" && q.earnSaveLoss !== null) {
    out.push(`Earned ${formatUsdCompact(q.earnSaveLoss)} in shared savings (PY2024)`);
  }
  if (q.vbc.differentiators.length > 0) {
    out.push(`Differentiated value-based care: ${q.vbc.differentiators.join(", ")}`);
  }
  if (category === "exploration") {
    out.push("No agentic research yet; need, readiness and timing are unknown");
  } else if (fresh.kind === "never") {
    out.push("Escalated by a reviewer; research has not been run");
  } else {
    out.push(`Research review due (last completed ${fresh.ageDays} days ago)`);
  }
  return out;
}

const unknownsOf = (category: Category): string[] =>
  category === "exploration" ? ["Need", "Implementation readiness", "Timing"] : [];

const snapshotOf = (c: Candidate, fresh: Freshness): SelectionSnapshot => ({
  observedFit: c.q.observedFit,
  coverage: c.q.coverage,
  lowerBound: c.q.lowerBound,
  upperBound: c.q.upperBound,
  nAb: c.q.scale.nAb,
  scaleTier: c.q.scale.tier,
  financial: c.q.financial,
  earnSaveLoss: c.q.earnSaveLoss,
  differentiators: [...c.q.vbc.differentiators],
  track: c.track,
  states: [...c.states],
  freshness: fresh.kind,
});

/**
 * Exploration: strategy-eligible, still New (never reviewed or reopened), never surfaced before and
 * never successfully researched. Excluding researched accounts prevents the feedback loop in which
 * research raises coverage and therefore rank, so the same accounts win every batch.
 * Follow-up: strategy-eligible Escalated accounts that need research (none or review due), and Saved
 * accounts whose research is review due; each is surfaced once per escalation or research completion.
 * Dismissed accounts are never selected. Unfilled follow-up slots go to exploration.
 */
export function selectBatch(
  candidates: readonly Candidate[],
  s: Strategy,
  now: number,
): SelectionResult {
  const allocation = allocationOf(s);
  const exploration: Candidate[] = [];
  const followUp: Candidate[] = [];
  let matching = 0;
  for (const c of candidates) {
    if (!passesFilters(c, s)) continue;
    matching++;
    if (c.review === "dismissed") continue;
    const fresh = researchFreshness(c.research, now);
    if (fresh.kind === "in_progress") continue;
    if (c.review === "new") {
      if (!c.surfacedBefore && fresh.kind === "never" && c.research.lastCompletedAt === null) {
        exploration.push(c);
      }
      continue;
    }
    if (c.followUpSurfaced) continue;
    const needsResearch = fresh.kind === "never" || fresh.kind === "review_due";
    if (c.review === "escalated" && needsResearch) followUp.push(c);
    else if (c.review === "saved" && fresh.kind === "review_due") followUp.push(c);
  }
  exploration.sort(compareCandidates);
  followUp.sort(compareCandidates);

  const followTake = followUp.slice(0, allocation.followUp);
  const redistributed = allocation.followUp - followTake.length;
  const exploreTake = exploration.slice(0, allocation.exploration + redistributed);
  const picked: { c: Candidate; category: Category }[] = [
    ...followTake.map((c) => ({ c, category: "follow_up" as const })),
    ...exploreTake.map((c) => ({ c, category: "exploration" as const })),
  ];
  // Follow-ups lead (they are already committed work); each group keeps its own deterministic order.
  const items: SelectedItem[] = picked.map(({ c, category }, i) => {
    const fresh = researchFreshness(c.research, now);
    return {
      key: c.key,
      externalId: c.externalId,
      name: c.name,
      rank: i + 1,
      category,
      rationale: rationaleOf(c, s, category, fresh),
      unknowns: unknownsOf(category),
      snapshot: snapshotOf(c, fresh),
    };
  });

  const notes: string[] = [];
  if (redistributed > 0) {
    const given = Math.max(0, Math.min(redistributed, exploreTake.length - allocation.exploration));
    notes.push(
      `${redistributed} follow-up slot${redistributed === 1 ? "" : "s"} had no candidate${
        given > 0 ? `; ${given} given to new-account exploration` : ""
      }.`,
    );
  }
  if (items.length < s.batchSize) {
    notes.push(
      `Returned ${items.length} of ${s.batchSize} requested: only ${exploration.length} new and ${followUp.length} follow-up accounts match the strategy and review state.`,
    );
  }
  return {
    items,
    requested: s.batchSize,
    allocation,
    eligible: { exploration: exploration.length, followUp: followUp.length },
    filled: {
      exploration: items.filter((i) => i.category === "exploration").length,
      followUp: followTake.length,
    },
    redistributed,
    matchingStrategy: matching,
    notes,
  };
}
