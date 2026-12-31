import type { Opportunity, SourceInfo } from "./architect";
import { DEMO_LINKS } from "./examples";
import { sha256Hex } from "./hash";
import type { OUTREACH_KINDS } from "./stages";
import { inSentence } from "./taxonomy";
import { yours } from "./text";

export type OutreachKind = (typeof OUTREACH_KINDS)[number];
export type Draft = { subject: string; body: string; claimRefs: string[] };

const SIGN_OFF = "Best regards,\n[Your name]\n[Your role]";
/** The one sentence that says what Axon is. A model may never put it in other words. */
export const AXON =
  "Axon, from Mirror Physics, is an agent environment for preclinical discovery that runs scientific tools and keeps an auditable record of each step.";

/**
 * Drafts from evidence without a model. Each message cites one public source, asks rather than asserts,
 * and leaves the sender blank so it never speaks as a real person.
 */
export function draftOutreach(input: {
  kind: OutreachKind;
  orgName: string;
  contactName: string | null;
  opportunity: Opportunity;
  sources: SourceInfo[];
  /** One line that links to a public Axon session. */
  demo?: string | null;
}): Draft {
  const { opportunity: o, orgName } = input;
  const first = o.observed[0];
  if (!first) throw new Error("Outreach needs at least one cited observation");
  const source = input.sources.find((s) => s.key === first.sourceKey);
  if (!source) throw new Error("The cited source is missing");
  const isPaper =
    first.sourceKey.startsWith("openalex:") || first.sourceKey.startsWith("europepmc:");
  const what = isPaper ? "paper" : first.sourceKey.startsWith("nih_") ? "project" : "page";
  const area = inSentence(o.title);
  const hello = `Hello ${input.contactName ?? "[Contact name]"},`;
  const saw = `I came across the ${what} “${source.title.replace(/\.$/, "")}” (${source.url}), which is linked to ${orgName}.`;
  const question = o.validate[0] ?? "How does your team handle this step today?";
  const body: Record<OutreachKind, { subject: string; text: string[] }> = {
    introduction: {
      subject: `A question about ${area} at ${orgName}`,
      text: [
        saw,
        `${AXON} I am trying to learn whether it would be useful for work like this, and I may be wrong about how your team is set up.`,
        `One question: ${question}`,
        "If this is not your area, I would be grateful to know who to ask.",
      ],
    },
    technical_partnership: {
      subject: `Technical partnership idea: ${area}`,
      text: [
        saw,
        `${AXON} ${o.integration}`,
        "Would you be open to a technical conversation about whether connecting the two would be worthwhile? We could begin with public data only.",
      ],
    },
    research_collaboration: {
      subject: `Possible collaboration on ${area}`,
      text: [
        saw,
        `${AXON} I would like to explore a small joint benchmark on public data, with the method and success criteria agreed in advance and results shared either way.`,
        `To shape it, it would help to know: ${question}`,
      ],
    },
    pilot_invitation: {
      subject: `Proposed pilot: ${area}`,
      text: [
        saw,
        `${AXON} I made you a two-minute video of how it could help with ${area}, and I have attached it. I worked from public pages, so some of it may be wrong about how your team is set up.`,
        "If it looks useful, would you try a small pilot? You choose the questions, you already know the answers, and we agree on a target before it starts.",
      ],
    },
    follow_up: {
      subject: `Following up: ${area} at ${orgName}`,
      text: [
        `I wrote earlier about ${area}, prompted by “${source.title.replace(/\.$/, "")}” (${source.url}).`,
        `The question I had was: ${question}`,
        "If the timing is wrong or this is not relevant, a short no is helpful too.",
      ],
    },
    discovery_meeting: {
      subject: `30 minutes on ${area}?`,
      text: [
        saw,
        `${AXON} Could we find 30 minutes to talk through your current process? I would mainly like to ask:`,
        o.validate.map((q) => `- ${q}`).join("\n"),
        "I will not need any confidential information.",
      ],
    },
  };
  const d = body[input.kind];
  if (input.demo)
    d.text.splice(
      // The questions stay right under the line that introduces them.
      input.kind === "discovery_meeting" ? 3 : 2,
      0,
      input.demo,
    );
  return {
    subject: d.subject,
    body: [hello, ...d.text, SIGN_OFF].join("\n\n"),
    claimRefs: [first.ref],
  };
}

/**
 * The first message to a second team. The first team's result, and even that there was one, stay out of it
 * unless everybody who answered said their other teams may be told. A team's name here is our own guess from
 * its papers, so the message never uses one.
 */
export function draftNextTeam(input: {
  orgName: string;
  /** Their newest paper on this work. */
  url: string;
  area: string;
  task: string;
  told: { questions: number; target: number; right: number; quote: string | null } | null;
}): Omit<Draft, "claimRefs"> {
  const { orgName, url, area, task, told } = input;
  return {
    subject: `A small trial of Axon on ${area}`,
    body: [
      "Hello [Contact name],",
      `I came across a recent paper from your team (${url}) that mentions ${area}.`,
      AXON,
      told
        ? `Another team at ${orgName} has just tried it. They wrote ${told.questions} questions they already knew the answers to and agreed on a target of ${told.target}. Axon got ${told.right} right.${told.quote ? ` One of them said: “${told.quote}”` : ""}`
        : null,
      `Your team could start with something small: ${inSentence(yours(task))}.`,
      "Would you like to try it with questions you choose and already know the answers to?",
      SIGN_OFF,
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}

export type DraftIssue = { rule: string; message: string };

/** Applied to every draft, whether written by rules, a model or a person, before it can be approved. */
export function checkDraft(
  d: { subject: string; body: string },
  allowedUrls: readonly string[],
): DraftIssue[] {
  const text = `${d.subject}\n${d.body}`;
  const issues: DraftIssue[] = [];
  const add = (rule: string, message: string) => issues.push({ rule, message });
  if (!d.subject.trim() || d.subject.length > 160)
    add("subject", "Subject must be 1 to 160 characters");
  if (d.body.trim().length < 40 || d.body.length > 4000)
    add("length", "Message must be 40 to 4,000 characters");
  if (/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text))
    add("email", "Contains an email address. Addresses are never stored or generated here");
  if (/\b\d+(?:\.\d+)?\s?(?:%|percent\b|x\b|-fold\b|times (?:faster|cheaper|better))/i.test(text))
    add("performance", "Contains a performance figure that no source supports");
  if (
    /\b(?:guarantee[ds]?|proven to|will (?:cut|reduce|save|double|accelerate)|revolutioni[sz]e)\b/i.test(
      text,
    )
  )
    add("promise", "Promises an outcome");
  if (/\b(?:your team (?:is|are) struggling|you (?:struggle|suffer)|your bottleneck)\b/i.test(text))
    add("assumption", "States an internal problem as fact");
  if (/\b(?:on behalf of|I work at|we at|I'm with|I am with) Mirror Physics\b/i.test(text))
    add("impersonation", "Speaks as Mirror Physics staff");
  // A demo shows what Axon does. It is no evidence about the organization, so it can't be the only link.
  const urls = (text.match(/https?:\/\/[^\s)<>”"]+/g) ?? []).filter(
    (u) => !DEMO_LINKS.has(u.replace(/[.,;:]+$/, "")),
  );
  const known = new Set(allowedUrls);
  if (urls.some((u) => !known.has(u) && !known.has(u.replace(/[.,;:]+$/, ""))))
    add("citation", "Links to a source that is not in the evidence");
  if (!urls.length) add("citation", "Cites no source");
  return issues;
}

/** An approval is bound to this hash, so any later edit invalidates it. */
export const draftHash = (d: {
  kind: string;
  recipient: string | null;
  subject: string;
  body: string;
}) => sha256Hex(JSON.stringify([d.kind, d.recipient, d.subject, d.body]));
