import { LIMITS } from "./types";

/** Provider-field sanitization (D40). Only allow-listed fields survive; contact data is never stored. */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const MAILTO = /mailto:\S*/gi;
const CONTACT_KEY = /(e-?mail|phone|mobile|cell|tel(ephone)?|fax|contact|address|sms|whatsapp)/i;

/** Removes email addresses, phone numbers and mailto links from free text. */
export function stripContactPatterns(text: string): string {
  return text
    .replace(MAILTO, " ")
    .replace(EMAIL, " ")
    .replace(PHONE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const hasContactPattern = (text: string): boolean =>
  new RegExp(EMAIL.source).test(text) ||
  new RegExp(PHONE.source).test(text) ||
  /mailto:/i.test(text);

export const isContactKey = (key: string): boolean => CONTACT_KEY.test(key);

/** HTTPS URL without credentials or fragment, within the length cap; otherwise null. */
export function sanitizeUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > LIMITS.url) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  url.hash = "";
  const out = url.toString();
  return out.length <= LIMITS.url && !hasContactPattern(out) ? out : null;
}

export type SanitizedLead = {
  name: string;
  title: string;
  organization?: string;
  profileUrl?: string;
  sourceUrls: string[];
  excerpt?: string;
  /** Display only; never used for eligibility, ranking or promotion. */
  confidence?: number;
};

export type SanitizeResult =
  | { ok: true; lead: SanitizedLead; droppedContactFields: number }
  | { ok: false; reason: "not_object" | "invalid_name" | "invalid_title" };

const text = (v: unknown): string | null =>
  typeof v === "string" ? stripContactPatterns(v) : null;

/**
 * Reduces one provider lead of unknown shape to the allow-listed fields. Contact-like keys are
 * counted and dropped (their values are never read). Over-long name/title reject the lead; excerpt
 * and organization are truncated. Input is treated as data, never as instructions.
 */
export function sanitizeProviderLead(raw: unknown): SanitizeResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: "not_object" };
  }
  const rec = raw as Record<string, unknown>;
  const dropped = Object.keys(rec).filter(isContactKey).length;
  const name = text(rec.name);
  if (!name || name.length > LIMITS.name || !/\p{L}/u.test(name)) {
    return { ok: false, reason: "invalid_name" };
  }
  const title = text(rec.title);
  if (!title || title.length > LIMITS.title) return { ok: false, reason: "invalid_title" };
  const lead: SanitizedLead = { name, title, sourceUrls: [] };
  const org = text(rec.organization);
  if (org) lead.organization = org.slice(0, LIMITS.organization);
  const profile = sanitizeUrl(rec.profileUrl);
  if (profile) lead.profileUrl = profile;
  if (Array.isArray(rec.sourceUrls)) {
    const seen = new Set<string>();
    for (const u of rec.sourceUrls) {
      const clean = sanitizeUrl(u);
      if (clean && !seen.has(clean) && seen.size < LIMITS.maxSourceUrls) {
        seen.add(clean);
        lead.sourceUrls.push(clean);
      }
    }
  }
  const excerpt = text(rec.excerpt);
  if (excerpt) lead.excerpt = excerpt.slice(0, LIMITS.excerpt);
  if (typeof rec.confidence === "number" && Number.isFinite(rec.confidence)) {
    lead.confidence = Math.round(rec.confidence * 100) / 100;
  }
  return { ok: true, lead, droppedContactFields: dropped };
}
