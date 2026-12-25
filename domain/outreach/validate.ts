import { domainOf } from "../research/validate";
import type { OutreachContent } from "./types";

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/;
const URL = /https?:\/\/\S+/i;
const MONEY = /\$\s?\d[\d,.]*\s?(?:[kKmMbB]|million|billion|thousand)?/g;
/** Claims of affiliation or of a confirmed problem or budget: never allowed in drafts. */
const AFFILIATION = /\bBeacon\b/i;
const CONFIRMED =
  /\b(?:we know|you(?:'re| are) struggling|your budget|you have budgeted|confirmed (?:that )?you)\b/i;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Validates model-written (or human-edited) outreach text. Rules protect against invented facts:
 * no contact data, no URLs, no dollar figures that no verified fact contains, no affiliation or
 * confirmed-problem language, bounded sizes. Sender and recipient stay placeholders.
 */
export function validateOutreach(
  raw: unknown,
  allowedFactText: string,
): { ok: true; value: OutreachContent } | { ok: false; reason: string } {
  if (!isRecord(raw)) return { ok: false, reason: "not_an_object" };
  const subject = typeof raw.subject === "string" ? raw.subject.trim() : "";
  const body = typeof raw.body === "string" ? raw.body.trim() : "";
  const questions = (Array.isArray(raw.discoveryQuestions) ? raw.discoveryQuestions : [])
    .filter((q): q is string => typeof q === "string")
    .map((q) => q.trim())
    .filter((q) => q.length >= 10);
  if (subject.length < 5 || subject.length > 120) return { ok: false, reason: "subject_length" };
  if (body.length < 80 || body.length > 1800) return { ok: false, reason: "body_length" };
  if (questions.length < 2 || questions.length > 8) return { ok: false, reason: "question_count" };
  if (questions.some((q) => q.length > 300)) return { ok: false, reason: "question_length" };
  const all = [subject, body, ...questions].join("\n");
  if (EMAIL.test(all) || PHONE.test(all)) return { ok: false, reason: "contact_data" };
  if (URL.test(all)) return { ok: false, reason: "url_in_draft" };
  if (AFFILIATION.test(all)) return { ok: false, reason: "affiliation_claim" };
  if (CONFIRMED.test(all)) return { ok: false, reason: "confirmed_problem_language" };
  for (const m of all.match(MONEY) ?? []) {
    if (!allowedFactText.includes(m.trim()))
      return { ok: false, reason: "unsupported_dollar_figure" };
  }
  return { ok: true, value: { subject, body, discoveryQuestions: questions } };
}

export { domainOf };
