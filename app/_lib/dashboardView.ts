import { type BudgetView, credits, creditsLeft } from "./peopleView";

/**
 * The dashboard's people and introduction coverage, as `network.peopleOverview` returns it. Accounts,
 * people and paths are different units and are never added together. Nothing is recomputed in the client.
 */
export type NextItem = { organizationId: string; externalId: string; name: string };
export type NextBucket = { count: number; items: NextItem[] };
export type PeopleOverview = {
  truncated: boolean;
  accountsWithDecisionMakers: number;
  accountsWithSupportedPaths: number;
  verifiedLeaders: number;
  relevantStakeholders: number;
  paths: { direct: number; oneIntermediary: number; potential: number };
  memberCount: number;
  next: { research: NextBucket; leadership: NextBucket; network: NextBucket; review: NextBucket };
};

export type NextStep = {
  key: "research" | "leadership" | "network" | "review";
  title: string;
  /** Up to three account names, for context. */
  accounts: string;
  /** The first account, so the step opens something specific. */
  first: NextItem;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const STEP_TEXT: Record<NextStep["key"], (n: number) => string> = {
  research: (n) => `Research ${plural(n, "shortlisted account", "shortlisted accounts")}`,
  leadership: (n) =>
    `Find decision-makers at ${plural(n, "researched account", "researched accounts")}`,
  network: (n) =>
    `Add network context for ${plural(n, "account", "accounts")} with decision-makers but no path`,
  review: (n) => `Review candidates at ${plural(n, "account", "accounts")}`,
};

/** Next steps in workflow order, one per non-empty bucket. */
export function nextSteps(p: PeopleOverview): NextStep[] {
  const out: NextStep[] = [];
  for (const key of ["research", "leadership", "network", "review"] as const) {
    const b = p.next[key];
    const first = b.items[0];
    if (b.count === 0 || !first) continue;
    out.push({
      key,
      title: STEP_TEXT[key](b.count),
      accounts: b.items.map((i) => i.name).join(", ") + (b.count > b.items.length ? ", …" : ""),
      first,
    });
  }
  return out;
}

/**
 * Sixtyfour credits are decision-maker discovery spend, in tenths of a credit. They are separate from the
 * Anthropic research budget (US dollars). Returns null when no credit budget is configured, which the
 * dashboard states plainly instead of showing a zero balance.
 */
export function creditSummary(b: BudgetView | null): {
  limit: string;
  spent: string;
  reserved: string;
  left: string;
} | null {
  const left = b ? creditsLeft(b) : null;
  if (!b || left === null) return null;
  return {
    limit: credits(b.limitTenths),
    spent: credits(b.spentTenths),
    reserved: credits(b.reservedTenths),
    left: credits(left),
  };
}
