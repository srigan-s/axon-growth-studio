import type { Finding, Opportunity } from "../research/types";

export type CapabilityHint = { capability: string; strength: string; whyRelevant: string };

export const OUTREACH_SYSTEM = `You write a short, respectful first-touch outreach draft and discovery questions for a healthcare workflow-software consultant, from VERIFIED public facts only.

Rules:
- Use only the facts provided. Never invent facts, figures, budgets, contract details, people, titles or contact details. Do not claim anything is a confirmed problem; frame workflow ideas as hypotheses and ask.
- Address the recipient as "[Recipient name]" and sign as "[Sender name], [Your company]". Never include emails, phone numbers or URLs.
- Never mention or imply any affiliation with any other company.
- Body 90-150 words, plain text: one sentence on a specific public fact, one on the single most relevant workflow named below (use its exact name), one low-pressure ask for a short discovery call. No generic claims about AI, efficiency or transformation. Mention only the workflows listed below; never claim data warehousing, analytics platforms, payer products, savings or outcomes. Questions: 3 to 5 discovery questions that test the hypotheses.
- Answer ONLY with JSON: {"subject": string, "body": string, "discoveryQuestions": string[]}`;

export function outreachUserPrompt(args: {
  name: string;
  states: string[];
  facts: Pick<Finding, "statement" | "evidenceDate" | "topic">[];
  opportunities: Pick<Opportunity, "title" | "basis" | "rationale">[];
  capabilities?: CapabilityHint[];
}): string {
  return [
    `Organization: ${args.name} (Medicare Shared Savings Program ACO; states: ${args.states.join(", ") || "unknown"}).`,
    `Verified facts (cite none by URL):\n${args.facts.map((f) => `- [${f.topic}${f.evidenceDate ? ` ${f.evidenceDate}` : ""}] ${f.statement}`).join("\n")}`,
    `Supported workflows to choose from (name one exactly; strength shows how well evidence supports it):\n${(args.capabilities ?? []).map((c) => `- ${c.capability} [${c.strength}]: ${c.whyRelevant}`).join("\n") || "- none"}`,
    `Workflow ideas (hypotheses to ask about, not established problems):\n${args.opportunities.map((o) => `- ${o.title}: ${o.rationale}`).join("\n")}`,
  ].join("\n\n");
}
