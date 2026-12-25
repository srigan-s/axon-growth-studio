import { CI_PRICE_TENTHS, FRESH_DAYS, RESERVE_TENTHS } from "../../domain/people/credits";
import type {
  EligibilityClass,
  ReviewState,
  RunStatus,
  SourceKind,
  Verification,
} from "../../domain/people/types";

/**
 * Typed contract between the People & Introductions tab and its data. The live workspace fills it from
 * `leadership.listPeople / listRuns / budgetStatus`; the fixture preview fills it from the same domain
 * functions. Eligibility is always the output of `classifyEligibility`; nothing here recomputes it.
 */
export type ClaimView = {
  claimId: string;
  claimType: "identity" | "role" | "affiliation" | "responsibility";
  sourceKind: SourceKind;
  url: string;
  domain: string;
  /** Text the verifier read on the source page. */
  excerpt: string;
  /** The reviewer's own words; shown separately from the excerpt. */
  reviewerRationale: string | null;
  verification: Verification;
  checkedAt: number;
  confirmedBy: string | null;
};

export type PersonView = {
  professionalId: string;
  affiliationId: string;
  displayName: string;
  title: string;
  employer: string;
  reviewState: ReviewState;
  origin: "provider" | "first_party" | "manual" | "synthetic";
  identityConflict: boolean;
  eligibility: EligibilityClass;
  reasons: string[];
  claims: ClaimView[];
};

export type RunView = {
  runId: string;
  status: RunStatus;
  provider: "sixtyfour_company_intelligence" | "fixture";
  creditTenths: number;
  reservedTenths: number;
  errorCode: string | null;
  counts: { leads: number; accepted: number; rejected: number } | null;
  startedAt: number;
  completedAt: number | null;
};

export type BudgetView = {
  liveEnabled: boolean;
  limitTenths: number;
  spentTenths: number;
  reservedTenths: number;
};

export type PeopleViewData = {
  /** True for a synthetic ACO (`SYN-*`): discovery uses the free fixture provider. */
  syntheticOrganization: boolean;
  people: PersonView[];
  runs: RunView[];
  budget: BudgetView;
  now: number;
};

// ---------------------------------------------------------------- labels

export const ELIGIBILITY_LABEL: Record<EligibilityClass, string> = {
  verified_leadership: "Verified leader",
  relevant_stakeholder: "Relevant stakeholder",
  candidate: "Candidate",
  excluded: "Excluded",
};

export const ELIGIBILITY_HELP: Record<EligibilityClass, string> = {
  verified_leadership:
    "A current, source-linked claim ties this person to a leadership role at this ACO.",
  relevant_stakeholder:
    "A current documented connection and a relevant function, short of verified leadership.",
  candidate: "Found, but not yet supported by current evidence. Shown for review; never counted.",
  excluded: "Rejected by a reviewer or not a relevant role.",
};

export const VERIFICATION_LABEL: Record<Verification, string> = {
  verified: "Checked on page",
  reviewer_confirmed: "Reviewer confirmed",
  excerpt_not_found: "Not found on page",
  page_not_retrieved: "Page not retrieved",
  unsupported_format: "PDF or binary, not checked",
  not_checked: "Not checked",
};

export const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
  first_party: "ACO website",
  official: "Official source",
  provider: "Provider-cited",
  third_party: "Third party",
};

export const CLAIM_TYPE_LABEL: Record<ClaimView["claimType"], string> = {
  identity: "Identity",
  role: "Role",
  affiliation: "Affiliation",
  responsibility: "Responsibility at this ACO",
};

const REASON_TEXT: Record<string, string> = {
  suppressed: "Suppressed",
  rejected_by_reviewer: "Rejected by a reviewer",
  role_not_relevant: "Role is not relevant to this search",
  identity_conflict_unresolved: "Possible duplicate identity. A reviewer must resolve it.",
  evidence_stale_reverification_required:
    "Evidence is over 12 months old. Check again or have a reviewer re-confirm it.",
  unverified_or_provider_only: "No current first-party evidence yet",
  documented_connection: "Documented connection to this ACO",
  "relationship:aco_leadership": "Evidence ties this person to ACO leadership",
  "relationship:aco_employee": "Evidence ties this person to the ACO",
};
export const reasonText = (r: string): string => REASON_TEXT[r] ?? "See evidence";

export const RUN_STATUS_LABEL: Record<RunStatus, string> = {
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  partial: "Result not retrieved",
  failed: "Failed",
  skipped_fresh: "Reused a recent result",
  skipped_budget: "Not run: credit budget",
};

const ERROR_TEXT: Record<string, string> = {
  live_disabled: "Live discovery is not enabled for this workspace.",
  budget_exhausted: "The provider credit budget does not cover another search.",
  not_configured: "The provider is not configured.",
  auth: "The provider rejected the credentials. The batch was stopped.",
  insufficient_credits: "The provider reported insufficient credits. The batch was stopped.",
  unexpected_charge: "The provider charged more than expected. The batch was stopped.",
  rate_limited: "The provider asked us to slow down.",
  validation: "The provider rejected the request.",
  unavailable: "The provider was unavailable.",
  timed_out: "The provider did not finish in time.",
  malformed_response: "The provider response could not be used.",
  batch_halted: "Skipped because an earlier search in the batch was stopped.",
  isolation_violation: "Blocked: synthetic and real data cannot be mixed.",
};
export const errorText = (code: string | null): string | null =>
  code === null ? null : (ERROR_TEXT[code] ?? "The search did not complete.");

// ---------------------------------------------------------------- credits

/** Credits are stored in tenths; display one decimal. */
export const credits = (tenths: number): string => (tenths / 10).toFixed(1);

export const creditsLeft = (b: BudgetView): number | null =>
  b.liveEnabled ? Math.max(0, b.limitTenths - b.spentTenths - b.reservedTenths) : null;

export const estimateTenths = (organizations: number, synthetic: boolean): number =>
  synthetic ? 0 : organizations * RESERVE_TENTHS;

export { CI_PRICE_TENTHS, FRESH_DAYS, RESERVE_TENTHS };

// ---------------------------------------------------------------- derived summaries

export const summarizePeople = (people: PersonView[]) => ({
  verified: people.filter((p) => p.eligibility === "verified_leadership").length,
  stakeholders: people.filter((p) => p.eligibility === "relevant_stakeholder").length,
  candidates: people.filter((p) => p.eligibility === "candidate").length,
});

const ORDER: Record<EligibilityClass, number> = {
  verified_leadership: 0,
  relevant_stakeholder: 1,
  candidate: 2,
  excluded: 3,
};
export const sortPeople = (people: PersonView[]): PersonView[] =>
  [...people].sort(
    (a, b) =>
      ORDER[a.eligibility] - ORDER[b.eligibility] || a.displayName.localeCompare(b.displayName),
  );

export type DiscoveryState =
  | { kind: "none" }
  | { kind: "active"; run: RunView }
  | { kind: "fresh"; run: RunView; ageDays: number }
  | { kind: "stale"; run: RunView; ageDays: number }
  | { kind: "partial"; run: RunView }
  | { kind: "failed"; run: RunView }
  | { kind: "skipped"; run: RunView };

/** Where the latest search stands. `fresh` means a completed result newer than FRESH_DAYS is reused. */
export function discoveryState(runs: RunView[], now: number): DiscoveryState {
  const latest = [...runs].sort((a, b) => b.startedAt - a.startedAt)[0];
  if (!latest) return { kind: "none" };
  if (latest.status === "queued" || latest.status === "running")
    return { kind: "active", run: latest };
  const completed = runs
    .filter((r) => r.status === "completed")
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))[0];
  if (completed && completed.completedAt !== null) {
    const ageDays = Math.floor((now - completed.completedAt) / 86_400_000);
    if (latest.status === "completed" || latest.status === "skipped_fresh") {
      return ageDays < FRESH_DAYS
        ? { kind: "fresh", run: completed, ageDays }
        : { kind: "stale", run: completed, ageDays };
    }
  }
  if (latest.status === "partial") return { kind: "partial", run: latest };
  if (latest.status === "failed") return { kind: "failed", run: latest };
  if (latest.status === "skipped_budget") return { kind: "skipped", run: latest };
  return { kind: "none" };
}

/**
 * Why the decision-maker list is empty. Each cause reads differently because the next step differs:
 * a disabled provider cannot be searched, a search that never ran can be started, a finished search
 * that found no eligible person is a result, and a search that did not complete is not a result.
 */
export type EmptyPeople =
  | "searching"
  | "provider_unavailable"
  | "not_searched"
  | "no_eligible"
  | "incomplete";

export function emptyPeopleKind(
  state: DiscoveryState,
  liveEnabled: boolean,
  synthetic: boolean,
): EmptyPeople {
  switch (state.kind) {
    case "active":
      return "searching";
    case "fresh":
    case "stale":
      return "no_eligible";
    case "partial":
    case "failed":
    case "skipped":
      return "incomplete";
    case "none":
      return liveEnabled || synthetic ? "not_searched" : "provider_unavailable";
  }
}

export const EMPTY_PEOPLE_TEXT: Record<EmptyPeople, { title: string; body: string }> = {
  searching: {
    title: "Searching for decision-makers",
    body: "Results appear here when the search finishes.",
  },
  provider_unavailable: {
    title: "Provider search is not available",
    body: "Nothing can be searched or charged. Evidence entered by hand can still be reviewed here.",
  },
  not_searched: {
    title: "Not searched yet",
    body: "Find decision-makers to see verified leaders, stakeholders and candidates with their evidence.",
  },
  no_eligible: {
    title: "No eligible decision-makers found",
    body: "The search finished without a person who meets the evidence rules. That is a result, not a failure; the sources may simply not name one.",
  },
  incomplete: {
    title: "The last search did not complete",
    body: "No people were saved from it. See the status above before searching again.",
  },
};
