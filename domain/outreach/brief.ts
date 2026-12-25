import type { OpportunityCard } from "../opportunities/match";
import type { Qualification } from "../qualification/types";
import type { ResearchResult } from "../research/types";
import type { OutreachContent } from "./types";

export type BriefInput = {
  org: { name: string; externalId: string; states: string[]; track: string };
  qualification: Qualification;
  research: { runId: string; model: string; completedAt: string; result: ResearchResult } | null;
  content: OutreachContent | null;
  opportunities?: OpportunityCard[];
  /** Finding ids that count toward the score (policy v2). Absent = not assessed. */
  eligibleFindingIds?: string[] | undefined;
  generatedAt: string;
};

const clean = (s: string) => s.replace(/\r?\n/g, " ").trim();

/**
 * The discovery brief. Facts, scores and sources are assembled deterministically from stored data;
 * only the outreach text and discovery questions come from the model/human. Hypotheses and unknowns
 * are labelled as such. No section is ever filled with invented content.
 */
export function assembleBrief(i: BriefInput): string {
  const q = i.qualification;
  const lines: string[] = [];
  lines.push(`# Discovery brief: ${i.org.name}`);
  lines.push(
    `CMS ACO ID ${i.org.externalId} · ${i.org.states.join(", ") || "states unknown"} · ${i.org.track} track · prepared ${i.generatedAt.slice(0, 10)}`,
  );
  lines.push(
    "> Independent prototype output, not affiliated with any named company. Built from public CMS data and AI-assisted public web research. Verify every claim against its source before use.",
  );
  lines.push("## Account snapshot");
  const fin = q.indicators.financial;
  lines.push(
    `- Scale: ${q.indicators.scale.nAb === null ? "unknown" : `${q.indicators.scale.nAb.toLocaleString("en-US")} assigned beneficiaries (${q.indicators.scale.period})`}`,
    `- Historical financial capacity: ${fin.capacity === "earned_payments" ? `earned shared savings of $${Math.round(fin.earnSaveLoss ?? 0).toLocaleString("en-US")} (PY2024); capacity, not a software budget` : fin.capacity === "no_positive_result" ? "no earned shared savings (PY2024)" : "unknown"}`,
    "- Software procurement budget: unknown (not in CMS data)",
  );
  lines.push("## Qualification and evidence coverage");
  lines.push(
    `Policy ${q.policyVersion}: evidence coverage ${q.coverage}%, policy range ${q.lowerBound.toFixed(1)}–${q.upperBound.toFixed(1)}, ${q.observedFit === null ? "observed fit not shown (coverage below 30%)" : `observed fit ${q.observedFit}`}. Disposition: ${q.disposition.label}. Coverage is how much of the policy is known, not confidence.`,
  );
  for (const d of q.dimensions)
    lines.push(
      `- ${d.label} (weight ${d.weight}): ${d.tier === null ? "unknown (not counted as zero)" : `tier ${d.tier}`}`,
    );
  lines.push("## Strategic opportunity");
  for (const w of q.why) lines.push(`- ${w.kind === "unknown" ? "Unknown: " : ""}${clean(w.text)}`);

  const facts = i.research?.result.findings.filter((f) => f.kind === "fact") ?? [];
  const inferences = i.research?.result.findings.filter((f) => f.kind === "inference") ?? [];
  const source = (f: { sources: { url: string }[]; evidenceDate: string | null }) =>
    `${f.sources[0]?.url ?? "no source"}${f.evidenceDate ? ` (${f.evidenceDate})` : ""}`;
  const eligible = i.eligibleFindingIds ? new Set(i.eligibleFindingIds) : null;
  lines.push("## Supporting evidence (cited public sources)");
  if (eligible) {
    lines.push(
      "_Facts marked “not scored” are shown for context: they concern another entity or program, or their excerpt could not be verified in the source._",
    );
  }
  if (facts.length === 0) lines.push("_None. No source-backed facts are available yet._");
  for (const f of facts) {
    const tag = eligible ? (eligible.has(f.id) ? " [scored]" : " [not scored]") : "";
    lines.push(`- ${clean(f.statement)}${tag} — ${source(f)}`);
  }
  if (inferences.length > 0) {
    lines.push("### Supported inferences (reasoned from the facts above, not directly stated)");
    for (const f of inferences) lines.push(`- ${clean(f.statement)} — ${source(f)}`);
  }
  const cards = i.opportunities ?? [];
  lines.push("## Relevant Beacon capabilities (matches are hypotheses, not confirmed problems)");
  if (cards.length === 0) lines.push("_No capability has supporting evidence yet._");
  for (const c of cards) {
    lines.push(`### ${c.capability} — ${c.strengthLabel}`);
    lines.push(`- Why relevant: ${clean(c.whyRelevant)}`);
    for (const f of c.confirmed) lines.push(`- Evidence: ${clean(f)}`);
    lines.push(`- Potential value (qualitative, unquantified): ${clean(c.businessValue)}`);
    lines.push(`- Implementation: ${clean(c.implementation[0] ?? "")}`);
    lines.push(`- Still unknown: ${c.unknowns.map(clean).join("; ")}`);
  }
  const opportunities = i.research?.result.opportunities ?? [];
  if (opportunities.length > 0) {
    lines.push("### Research-suggested hypotheses to test (not confirmed problems)");
    for (const o of opportunities) {
      lines.push(
        `- **${clean(o.title)}** (${o.basis === "supported_inference" ? "supported by cited findings" : "discovery hypothesis"}): ${clean(o.rationale)}`,
      );
    }
  }
  lines.push("## Customer discovery questions");
  const questions = [
    ...(i.content?.discoveryQuestions ?? []),
    ...cards.flatMap((c) => c.discoveryQuestions),
    ...opportunities.map((o) => o.discoveryQuestion),
  ];
  if (questions.length === 0) lines.push("_None yet._");
  [...new Set(questions.map(clean))].forEach((question, n) => {
    lines.push(`${n + 1}. ${question}`);
  });
  lines.push("## Risks and unresolved assumptions");
  lines.push("### Known unknowns");
  const unknowns = i.research?.result.unknowns ?? [];
  if (unknowns.length === 0) lines.push("_None recorded._");
  for (const u of unknowns) lines.push(`- ${u.topic}: ${clean(u.note)}`);
  lines.push("## Outreach and approval status");
  lines.push(
    "_Draft for human review; never sent by this tool. Approval status is recorded in the app._",
  );
  if (i.content) {
    lines.push(`**Subject:** ${clean(i.content.subject)}`, "", i.content.body.trim());
  } else {
    lines.push("_No draft yet._");
  }
  lines.push("## Source references");
  lines.push(
    i.research
      ? `Research run ${i.research.runId} · ${i.research.model} · completed ${i.research.completedAt.slice(0, 10)}. Scores are computed by deterministic policy rules from verified facts; the model supplies no number.`
      : "No research run. Scores use CMS public data only.",
  );
  return `${lines.join("\n")}\n`;
}
