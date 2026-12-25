/**
 * Research freshness (Block H5). Derived only from stored run timestamps and statuses; computing it
 * never costs anything. "Recent" means a research run COMPLETED recently. It says nothing about
 * whether the underlying sources are recent or whether their claims are correct.
 */
export const RESEARCH_FRESH_DAYS = 30;
const DAY_MS = 24 * 3600 * 1000;

export type AttemptStatus = "running" | "completed" | "inconclusive" | "failed";

export type ResearchTrace = {
  /** Latest COMPLETED run (the one scoring uses). Null when none. */
  lastCompletedAt: number | null;
  /** Latest run of any status, including running, failed and inconclusive. */
  lastAttemptAt: number | null;
  lastAttemptStatus: AttemptStatus | null;
};

export const NO_RESEARCH: ResearchTrace = {
  lastCompletedAt: null,
  lastAttemptAt: null,
  lastAttemptStatus: null,
};

export type Freshness = {
  kind: "never" | "recent" | "review_due" | "in_progress";
  lastSuccessAt: number | null;
  lastAttemptAt: number | null;
  /** Set when the latest attempt came after the last success and did not complete. */
  lastAttemptNote: "failed" | "inconclusive" | null;
  ageDays: number | null;
};

export function researchFreshness(t: ResearchTrace, now: number): Freshness {
  const note =
    t.lastAttemptAt !== null &&
    (t.lastCompletedAt === null || t.lastAttemptAt > t.lastCompletedAt) &&
    (t.lastAttemptStatus === "failed" || t.lastAttemptStatus === "inconclusive")
      ? t.lastAttemptStatus
      : null;
  const ageDays =
    t.lastCompletedAt === null ? null : Math.max(0, Math.floor((now - t.lastCompletedAt) / DAY_MS));
  const base = {
    lastSuccessAt: t.lastCompletedAt,
    lastAttemptAt: t.lastAttemptAt,
    lastAttemptNote: note,
    ageDays,
  };
  if (t.lastAttemptStatus === "running") return { kind: "in_progress", ...base };
  if (t.lastCompletedAt === null) return { kind: "never", ...base };
  // A failed attempt never refreshes: freshness follows the last successful completion only.
  return {
    kind: ageDays !== null && ageDays <= RESEARCH_FRESH_DAYS ? "recent" : "review_due",
    ...base,
  };
}

export function freshnessLabel(f: Freshness): string {
  if (f.kind === "in_progress") return "Research in progress";
  if (f.kind === "never") return "Never researched";
  if (f.kind === "recent") {
    return f.ageDays === 0 ? "Researched today" : `Researched ${f.ageDays} days ago`;
  }
  return `Review due (${f.ageDays} days)`;
}
