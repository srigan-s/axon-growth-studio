import type { CatalogEntry } from "./capabilities";
import type { Match } from "./matching";
import type { VerifiedClaim } from "./profile";
import { DIMENSION_LABELS, type DimensionResult, type FitScore } from "./scoring";
import { inSentence, LABELS, ORG_TYPES } from "./taxonomy";

export const ARCHITECT_VERSION = "architect-1.0.0";

export type SourceInfo = { key: string; title: string; url: string; publishedAt: string | null };
export type Observation = { statement: string; excerpt: string; ref: string; sourceKey: string };
export type Opportunity = {
  capabilityKey: string;
  title: string;
  score: number;
  confidence: "high" | "medium" | "low";
  documentation: string;
  observed: Observation[];
  problem: string;
  plausibility: string;
  integration: string;
  unknowns: string[];
  validate: string[];
};

const list = (xs: string[]) =>
  xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
const label = (k: string) => LABELS[k] ?? k.replaceAll("_", " ");

export function buildOpportunities(input: {
  name: string;
  disposition: string;
  matches: Match[];
  claims: VerifiedClaim[];
  capabilities: CatalogEntry[];
  limit?: number;
}): Opportunity[] {
  if (input.disposition === "out_of_scope") return [];
  const claims = new Map(
    input.claims.filter((c) => c.verdict.status === "eligible").map((c) => [c.ref, c]),
  );
  return input.matches.slice(0, input.limit ?? 5).flatMap((m) => {
    const cap = input.capabilities.find((c) => c.key === m.capabilityKey);
    const observed = m.claimIds.flatMap((id) => {
      const c = claims.get(id);
      return c
        ? [{ statement: c.statement, excerpt: c.excerpt, ref: c.ref, sourceKey: c.sourceId }]
        : [];
    });
    if (!cap || !observed.length) return [];
    const sources = new Set(observed.map((o) => o.sourceKey)).size;
    const workflows = list(m.workflowKeys.map((k) => label(k)));
    const tools = m.toolKeys.map(label);
    return [
      {
        capabilityKey: cap.key,
        title: cap.name,
        score: m.score,
        confidence: sources >= 3 ? "high" : sources === 2 ? "medium" : "low",
        documentation: cap.verificationStatus,
        observed,
        problem: `${cap.pilot.hypothesis}. This is a hypothesis to test in conversation; no source confirms it for ${input.name}.`,
        plausibility:
          `${sources} public source${sources === 1 ? "" : "s"} linked to ${input.name} refer${sources === 1 ? "s" : ""} to ${workflows}. ` +
          (cap.verificationStatus === "documented"
            ? "Mirror Physics describes this capability publicly."
            : "Mirror Physics only lists a related integration, so confirm the capability first."),
        integration: tools.length
          ? `Start from ${list(tools)}, which appear${tools.length === 1 ? "s" : ""} in both the organization's sources and Axon's public integration list.`
          : `Proposed starting tools from Axon's public integration list: ${list(cap.integrations.slice(0, 4))}. No source confirms which tools ${input.name} uses for this.`,
        unknowns: [
          "Whether the work runs in-house or with collaborators",
          ...(tools.length ? [] : ["Current software for this step"]),
          "Who owns the workflow and how often it runs",
        ],
        validate: cap.pilot.questions,
      },
    ];
  });
}

export const PROPOSAL_SECTIONS = [
  ["organization", "Organization overview"],
  ["context", "Research context"],
  ["reasons", "Evidence-backed reasons to talk"],
  ["workflows", "Observed scientific workflows"],
  ["bottlenecks", "Bottleneck hypotheses"],
  ["capabilities", "Relevant Axon capabilities"],
  ["architecture", "Proposed integration architecture"],
  ["inputs", "Inputs needed from the customer"],
  ["security", "Data security considerations"],
  ["dependencies", "Technical dependencies"],
  ["scope", "Pilot scope"],
  ["timeline", "Proposed timeline"],
  ["success", "Success criteria"],
  ["validation", "Scientific validation requirements"],
  ["questions", "Discovery questions"],
  ["risks", "Risks and unknowns"],
  ["next", "Recommended next steps"],
  ["references", "References"],
] as const;

export type ProposalSection = { key: string; title: string; body: string };
export type Proposal = {
  title: string;
  sections: ProposalSection[];
  references: { n: number; title: string; url: string; publishedAt: string | null }[];
  claimRefs: string[];
};

const bullets = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");
const uniq = <T>(xs: T[]) => [...new Set(xs)];

/** Every section is assembled from stored evidence and the capability catalog. No savings figure is included: the value estimate stays in the app. */
export function buildProposal(input: {
  org: {
    name: string;
    orgType: string;
    disposition: string;
    dispositionReason: string | null;
    city: string | null;
    country: string | null;
    website: string | null;
  };
  opportunities: Opportunity[];
  claims: VerifiedClaim[];
  dimensions: DimensionResult[];
  fit: FitScore;
  sources: SourceInfo[];
  capabilities: CatalogEntry[];
  profile: { modalities: string[]; therapeuticAreas: string[]; stages: string[]; tools: string[] };
}): Proposal {
  const { org, opportunities: opps } = input;
  if (!opps.length)
    throw new Error("A pilot proposal needs at least one evidence-backed opportunity");
  const byKey = new Map(input.sources.map((s) => [s.key, s]));
  const refs: Proposal["references"] = [];
  const claimRefs = new Set<string>();
  const cite = (sourceKey: string) => {
    const s = byKey.get(sourceKey);
    if (!s) return "";
    let r = refs.find((x) => x.url === s.url);
    if (!r) {
      r = { n: refs.length + 1, title: s.title, url: s.url, publishedAt: s.publishedAt };
      refs.push(r);
    }
    return ` [${r.n}]`;
  };
  const caps = opps.flatMap((o) => input.capabilities.find((c) => c.key === o.capabilityKey) ?? []);
  const lead = opps[0];
  const leadCap = caps[0];
  if (!lead || !leadCap) throw new Error("Unknown capability");
  const eligible = input.claims.filter((c) => c.verdict.status === "eligible");
  const quote = (o: Observation) => {
    claimRefs.add(o.ref);
    return `${o.statement} “${o.excerpt}”${cite(o.sourceKey)}`;
  };
  const place = [org.city, org.country].filter(Boolean).join(", ");
  const seenQuote = new Set<string>();
  const freshQuotes = (o: Opportunity, n: number) =>
    o.observed
      .filter((x) => {
        if (seenQuote.has(x.excerpt)) return false;
        seenQuote.add(x.excerpt);
        return true;
      })
      .slice(0, n);

  const undocumented = eligible.filter(
    (c) =>
      c.claimType === "workflow" &&
      input.capabilities.some(
        (k) => k.verificationStatus === "not_documented" && k.workflowKeys.includes(c.claimKey),
      ),
  );
  const bottlenecks = eligible.filter((c) => c.claimType === "bottleneck").slice(0, 3);
  const body: Record<(typeof PROPOSAL_SECTIONS)[number][0], string> = {
    organization: [
      `${org.name} is classified here as ${(ORG_TYPES[org.orgType] ?? org.orgType).toLowerCase()}${place ? `, based in ${place}` : ""}.`,
      org.website ? `Website: ${org.website}` : "No official website is on record.",
      ...(org.dispositionReason ? [`Relationship flag: ${org.dispositionReason}`] : []),
    ].join("\n\n"),
    context: bullets([
      `Modalities seen in public sources: ${list(input.profile.modalities.map(label)) || "none found"}`,
      `Therapeutic areas seen in public sources: ${list(input.profile.therapeuticAreas.map(label)) || "none found"}`,
      `Active sponsored trials by phase: ${list(input.profile.stages.map((s) => s.replace("PHASE", "Phase ").replaceAll("_", " ").toLowerCase())) || "none found"}`,
      `Tools named in public sources: ${list(input.profile.tools.map(label)) || "none found"}`,
    ]),
    reasons: bullets(
      input.dimensions
        .filter((d) => d.score !== null)
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
        .slice(0, 3)
        .map((d) => `**${DIMENSION_LABELS[d.dimension]} (${d.score}/100):** ${d.rationale}`),
    ),
    workflows: bullets(opps.flatMap((o) => freshQuotes(o, 2).map(quote))),
    bottlenecks: [
      "These are hypotheses. Public sources cannot show how work runs inside the organization.",
      bullets(opps.slice(0, 3).map((o) => `**${o.title}:** ${o.problem}`)),
      ...(bottlenecks.length
        ? [
            "Limitations its affiliated authors describe for the field:",
            bullets(
              bottlenecks.map((c) => {
                claimRefs.add(c.ref);
                return `“${c.excerpt}”${cite(c.sourceId)}`;
              }),
            ),
          ]
        : []),
    ].join("\n\n"),
    capabilities: bullets(
      caps.map(
        (c) =>
          `**${c.name}** (${c.verificationStatus === "documented" ? "publicly documented" : "inferred from an integration"}): ${c.description} Limits: ${c.limitations.map(inSentence).join("; ")}. Source: ${c.documentationUrl}`,
      ),
    ),
    architecture: [
      "Proposed design, to be confirmed with both technical teams:",
      bullets([
        "**Customer side:** public or approved data in a dedicated project folder",
        `**Axon side:** an agent run that calls ${list(leadCap.integrations.slice(0, 4))}`,
        "**Return path:** results, report and tool-call trace exported to the customer's existing record system",
        "**Later, if the pilot succeeds:** connections to internal tools, data and compute",
      ]),
      lead.integration,
    ].join("\n\n"),
    inputs: bullets(uniq(caps.slice(0, 3).flatMap((c) => c.inputs))),
    security: bullets([
      "Start with public data only, so no confidential structures leave the customer",
      "Mirror Physics publishes SOC 2 Type II, ISO 27001, private cloud deployment and zero-retention options: https://www.mirrorphysics.com/security. Request the current reports before sharing data",
      "Agree data classification, retention and deletion before any proprietary compound is used",
    ]),
    dependencies: bullets(
      uniq([
        ...caps.slice(0, 3).map((c) => `Compute for ${inSentence(c.name)}: ${c.compute}`),
        "Licences for any commercial tool the customer wants connected",
        "A named scientist who can judge results",
      ]),
    ),
    scope: [
      `**One workflow:** ${leadCap.pilot.task}.`,
      `**Out of scope:** proprietary data, integration with production systems and any claim about compound progression.${caps[1] ? ` ${caps[1].name} is the natural second step, only if the first meets its criteria.` : ""}`,
    ].join("\n\n"),
    timeline: [
      "Follows the path Mirror Physics publishes at https://www.mirrorphysics.com/pricing. The weekly split is a proposal.",
      bullets([
        "**Meet:** one discovery call to confirm the workflow and owner",
        "**Explore (up to 2 weeks, public data):** run the workflow and compare with known results",
        "**Evaluate (1 to 3 months, dedicated private cloud):** repeat on an approved customer case",
        "**Decide:** review against the success criteria below",
      ]),
    ].join("\n\n"),
    success: [
      "No baseline is known. Measure the customer's current process first, then agree thresholds before the pilot starts.",
      bullets(
        uniq([...leadCap.pilot.success, "Time and hands-on effort, recorded for both approaches"]),
      ),
      "**How value will be measured:** hours freed a month = (hands-on hours per run today − hands-on hours per run with Axon) × runs a month. Multiply by the cost of an hour to get dollars.",
    ].join("\n\n"),
    validation: bullets([
      "Fix datasets, settings and thresholds before seeing results",
      "Include negative controls or known failures, not only easy cases",
      "Have a domain scientist review results without knowing which method produced them",
      ...leadCap.limitations,
    ]),
    questions: bullets(
      uniq([
        ...opps.slice(0, 4).flatMap((o) => o.validate),
        "How many times a month does this run, and how many hands-on hours does each run take?",
        "What would make this pilot not worth doing?",
      ]),
    ),
    risks: bullets(
      uniq([
        ...opps.slice(0, 2).flatMap((o) => o.unknowns),
        ...input.dimensions
          .filter((d) => d.score === null)
          .map((d) => `${DIMENSION_LABELS[d.dimension]} is unknown: ${d.rationale}`),
        ...(undocumented.length
          ? [
              `Sources mention ${list(uniq(undocumented.map((c) => inSentence(label(c.claimKey)))))}, which we did not find in Axon's public documentation${cite(undocumented[0]?.sourceId ?? "")}. Do not offer it without confirmation`,
            ]
          : []),
        ...(org.disposition === "potential_competitor"
          ? ["This organization may compete with Axon. Discuss partnership, not a standard sale"]
          : []),
      ]),
    ),
    next: [
      "1. A domain scientist at Mirror Physics reviews this brief and its sources",
      "2. Confirm the best contact and check for an existing relationship",
      "3. Approve an introduction, then ask for a 30-minute discovery call",
      "4. Agree the test case and success criteria in writing",
    ].join("\n"),
    references: "",
  };
  body.references = refs
    .map((r) => `${r.n}. ${r.title}${r.publishedAt ? ` (${r.publishedAt})` : ""}. ${r.url}`)
    .join("\n");
  return {
    title: `${org.name}: ${inSentence(leadCap.name)} pilot`,
    sections: PROPOSAL_SECTIONS.map(([key, title]) => ({ key, title, body: body[key] })),
    references: refs,
    claimRefs: [...claimRefs],
  };
}

export const DISCLAIMER =
  "Prepared with Axon Growth Studio, an independent demonstration. Not an official Mirror Physics document. Hypotheses and proposed designs need review before use.";

export function proposalMarkdown(p: Pick<Proposal, "title" | "sections">, date: string): string {
  return [
    `# ${p.title}`,
    `*${DISCLAIMER} Generated ${date}.*`,
    ...p.sections.map((s, i) => `## ${i + 1}. ${s.title}\n\n${s.body}`),
  ].join("\n\n");
}
