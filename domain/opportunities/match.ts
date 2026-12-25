import type { Qualification } from "../qualification/types";
import type { Finding } from "../research/types";
import type { Capability, CapabilityRegistry } from "./registry";

export type MatchEvidence = {
  kind: "cms" | "research";
  label: string;
  /** Research finding id, for linking. */
  findingId?: string;
  attribution?: string;
  /** Counts toward score (eligible). false = shown as context only. */
  eligible?: boolean;
};

export type EvidenceStrength = "supported" | "indicative" | "context_only" | "hypothesis";

export type OpportunityCard = {
  capabilityId: string;
  capability: string;
  strength: EvidenceStrength;
  strengthLabel: string;
  confirmed: string[];
  hypothetical: string[];
  evidence: MatchEvidence[];
  whyRelevant: string;
  businessValue: string;
  implementation: string[];
  discoveryQuestions: string[];
  unknowns: string[];
  namedOn: string[];
};

export type AssessedFinding = {
  finding: Finding;
  attribution: string;
  eligible: boolean;
};

export type MatchInput = {
  qualification: Pick<Qualification, "hypotheses" | "indicators">;
  participantCount: number | null;
  findings: AssessedFinding[];
};

const STRENGTH_LABEL: Record<EvidenceStrength, string> = {
  supported: "Supported: verified evidence about this ACO or a participant",
  indicative: "Indicative: CMS data suggests relevance; no organization-specific evidence yet",
  context_only: "Context only: related evidence is about another entity or is unverified",
  hypothesis: "Hypothesis: no supporting evidence found",
};

const CMS_TRIGGERS: Record<string, { hypothesisId: string; why: string }[]> = {
  quality_gap_closure: [
    {
      hypothesisId: "quality-reporting",
      why: "CMS PY2024 data shows the quality performance standard was not met.",
    },
  ],
  risk_adjustment_coding: [
    {
      hypothesisId: "financial-performance",
      why: "The ACO is in two-sided risk and PY2024 ended with owed shared losses.",
    },
  ],
  referral_management: [
    {
      hypothesisId: "participant-coordination",
      why: "The ACO lists a large number of participant legal-name records.",
    },
  ],
};

/**
 * Deterministic capability-to-organization matching. Strength comes from evidence class only:
 * supported (an eligible research fact), indicative (a CMS-derived trigger), context only (matching
 * findings that are not eligible), else hypothesis. No score, ROI or confirmed need is produced.
 */
export function matchOpportunities(
  registry: CapabilityRegistry,
  input: MatchInput,
): OpportunityCard[] {
  const cards: OpportunityCard[] = [];
  for (const cap of registry.capabilities) {
    const card = matchOne(cap, registry, input);
    if (card) cards.push(card);
  }
  const rank: Record<EvidenceStrength, number> = {
    supported: 0,
    indicative: 1,
    context_only: 2,
    hypothesis: 3,
  };
  return cards.sort((a, b) => rank[a.strength] - rank[b.strength]);
}

function matchOne(
  cap: Capability,
  registry: CapabilityRegistry,
  input: MatchInput,
): OpportunityCard | null {
  const evidence: MatchEvidence[] = [];
  const confirmed: string[] = [];
  const hypothetical: string[] = [];
  const matched = input.findings.filter(
    (a) => a.finding.kind !== "hypothesis" && cap.keywords.test(a.finding.statement),
  );
  for (const a of matched) {
    evidence.push({
      kind: "research",
      label: a.finding.statement,
      findingId: a.finding.id,
      attribution: a.attribution,
      eligible: a.eligible,
    });
    (a.eligible ? confirmed : hypothetical).push(
      a.eligible ? a.finding.statement : `Not scored (${a.attribution}): ${a.finding.statement}`,
    );
  }
  let cms = false;
  for (const t of CMS_TRIGGERS[cap.id] ?? []) {
    if (input.qualification.hypotheses.some((h) => h.id === t.hypothesisId)) {
      cms = true;
      evidence.push({ kind: "cms", label: t.why });
      confirmed.push(t.why);
    }
  }
  const eligibleHit = matched.some((a) => a.eligible);
  const strength: EvidenceStrength = eligibleHit
    ? "supported"
    : cms
      ? "indicative"
      : matched.length > 0
        ? "context_only"
        : "hypothesis";
  // A bare hypothesis with nothing to say is noise: only keep it for capabilities named on the FAQ.
  if (strength === "hypothesis") return null;
  hypothetical.push(
    `Whether ${cap.name.toLowerCase()} is a problem for this organization is not established; it is a discovery topic.`,
  );
  const why =
    strength === "supported"
      ? "Verified evidence about this organization touches this workflow."
      : strength === "indicative"
        ? "CMS public data points toward this workflow area, but nothing organization-specific confirms a need."
        : "Related findings exist, but they concern another entity or could not be verified, so they do not count.";
  const unknowns = [
    "Current tooling and whether this workflow is already automated",
    "Procurement budget and decision-maker (public data does not show either)",
    `Fit: the vendor states its customers are ${(registry.statedCustomer.split(".")[0] ?? "").toLowerCase()}; applying that to this buyer is an inference`,
  ];
  return {
    capabilityId: cap.id,
    capability: cap.name,
    strength,
    strengthLabel: STRENGTH_LABEL[strength],
    confirmed,
    hypothetical,
    evidence,
    whyRelevant: why,
    businessValue: cap.businessValue,
    implementation: cap.implementation,
    discoveryQuestions: cap.discoveryQuestions,
    unknowns,
    namedOn: cap.namedOn,
  };
}

/** Capabilities with no match, listed so absence of evidence is visible rather than hidden. */
export function unmatchedCapabilities(
  registry: CapabilityRegistry,
  cards: OpportunityCard[],
): string[] {
  const hit = new Set(cards.map((c) => c.capabilityId));
  return registry.capabilities.filter((c) => !hit.has(c.id)).map((c) => c.name);
}

/** Convenience: cards for one organization from its latest research result and assessments. */
export function opportunitiesFor(
  registry: CapabilityRegistry,
  qualification: Pick<Qualification, "hypotheses" | "indicators">,
  participantCount: number | null,
  result: { findings: Finding[] } | null,
  assessments: Record<string, { attribution: { attribution: string }; eligible: boolean }> | null,
): OpportunityCard[] {
  const findings: AssessedFinding[] = (result?.findings ?? []).map((finding) => ({
    finding,
    attribution: assessments?.[finding.id]?.attribution.attribution ?? "unresolved",
    eligible: assessments?.[finding.id]?.eligible ?? false,
  }));
  return matchOpportunities(registry, { qualification, participantCount, findings });
}
