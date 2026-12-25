import type {
  Finding,
  FindingKind,
  FindingTopic,
  Opportunity,
  ResearchResult,
  ResearchSource,
  SignalType,
  Unknown,
} from "./types";
import { EVIDENCE_NATURES, FINDING_KINDS, FINDING_TOPICS, SIGNAL_TYPES } from "./types";

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/;
const MAX_FINDINGS = 24;
const MAX_OPPORTUNITIES = 8;

export function normalizeUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    const path = url.pathname.replace(/\/+$/, "");
    return `${url.protocol}//${url.hostname.toLowerCase()}${path}${url.search}`;
  } catch {
    return null;
  }
}

export const domainOf = (url: string): string => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, min: number, max: number): string | null =>
  typeof v === "string" && v.trim().length >= min && v.trim().length <= max ? v.trim() : null;
const hasContactData = (text: string) => EMAIL.test(text) || PHONE.test(text);

/** YYYY, YYYY-MM or YYYY-MM-DD, valid and not in the future. */
export function parseEvidenceDate(raw: unknown, today: string): string | null {
  if (typeof raw !== "string") return null;
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(raw.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : 1;
  const day = m[3] ? Number(m[3]) : 1;
  if (year < 2000 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${m[1]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return iso <= today ? raw.trim() : null;
}

export type ValidateContext = {
  /** Every URL that actually appeared in a search or fetch tool result during the run. */
  seenUrls: ReadonlySet<string>;
  /** ISO timestamp of the run (becomes each source's retrievedAt). */
  retrievedAt: string;
};

/**
 * Validates untrusted model output. Invalid items are dropped and counted, never repaired or invented.
 * A source is accepted only if its URL was really returned by a tool (provenance), so a fabricated URL
 * can never become evidence. Facts and inferences require at least one accepted source.
 */
export function validateResearchOutput(
  raw: unknown,
  ctx: ValidateContext,
): { ok: true; value: ResearchResult } | { ok: false; reason: string } {
  if (!isRecord(raw)) return { ok: false, reason: "output_not_an_object" };
  const reasons: string[] = [];
  let rejected = 0;
  const reject = (why: string) => {
    rejected += 1;
    if (reasons.length < 12 && !reasons.includes(why)) reasons.push(why);
  };
  const today = ctx.retrievedAt.slice(0, 10);
  const seen = new Set(
    [...ctx.seenUrls].map((u) => normalizeUrl(u)).filter((u): u is string => !!u),
  );

  const findings: Finding[] = [];
  const rawFindings = Array.isArray(raw.findings) ? raw.findings.slice(0, MAX_FINDINGS * 2) : [];
  for (const item of rawFindings) {
    if (findings.length >= MAX_FINDINGS) break;
    if (!isRecord(item)) {
      reject("finding_not_object");
      continue;
    }
    const kind = FINDING_KINDS.find((k) => k === item.kind) as FindingKind | undefined;
    const topic = FINDING_TOPICS.find((t) => t === item.topic) as FindingTopic | undefined;
    const statement = str(item.statement, 10, 400);
    if (!kind || !topic || !statement) {
      reject("finding_shape_invalid");
      continue;
    }
    if (hasContactData(statement)) {
      reject("contact_data_in_finding");
      continue;
    }
    const sources: ResearchSource[] = [];
    for (const s of Array.isArray(item.sources) ? item.sources.slice(0, 4) : []) {
      if (!isRecord(s) || typeof s.url !== "string") continue;
      const normalized = normalizeUrl(s.url);
      if (!normalized || !seen.has(normalized)) {
        reject("source_url_not_returned_by_tools");
        continue;
      }
      const excerpt = str(s.excerpt, 0, 300) ?? "";
      if (hasContactData(excerpt)) {
        reject("contact_data_in_source_excerpt");
        continue;
      }
      sources.push({
        url: s.url.trim().slice(0, 500),
        title: str(s.title, 0, 200) ?? domainOf(s.url),
        retrievedAt: ctx.retrievedAt,
        excerpt,
      });
    }
    if (kind !== "hypothesis" && sources.length === 0) {
      reject("fact_or_inference_without_valid_source");
      continue;
    }
    const signal = SIGNAL_TYPES.find((t) => t === item.signal) as SignalType | undefined;
    const confidence =
      item.confidence === "high" || item.confidence === "medium" || item.confidence === "low"
        ? item.confidence
        : "low";
    findings.push({
      id: `f${findings.length + 1}`,
      kind,
      topic,
      signal: signal ?? null,
      evidenceNature: EVIDENCE_NATURES.find((n) => n === item.evidenceNature) ?? "unspecified",
      statement,
      evidenceDate: parseEvidenceDate(item.evidenceDate, today),
      confidence,
      sources,
    });
  }

  // Opportunities may only cite findings that survived validation.
  const ids = new Set(findings.map((f) => f.id));
  const opportunities: Opportunity[] = [];
  for (const item of Array.isArray(raw.opportunities) ? raw.opportunities : []) {
    if (opportunities.length >= MAX_OPPORTUNITIES) break;
    if (!isRecord(item)) {
      reject("opportunity_not_object");
      continue;
    }
    const title = str(item.title, 5, 120);
    const rationale = str(item.rationale, 10, 500);
    const question = str(item.discoveryQuestion, 10, 300);
    if (!title || !rationale || !question || hasContactData(`${title} ${rationale} ${question}`)) {
      reject("opportunity_invalid");
      continue;
    }
    const findingIds = (Array.isArray(item.findingIds) ? item.findingIds : [])
      .filter((x): x is string => typeof x === "string" && ids.has(x))
      .slice(0, 6);
    // Without surviving evidence an opportunity can only be a hypothesis.
    const basis =
      item.basis === "supported_inference" && findingIds.length > 0
        ? "supported_inference"
        : "hypothesis";
    opportunities.push({
      id: `o${opportunities.length + 1}`,
      title,
      basis,
      rationale,
      findingIds,
      discoveryQuestion: question,
    });
  }

  const unknowns: Unknown[] = [];
  for (const item of Array.isArray(raw.unknowns) ? raw.unknowns.slice(0, 8) : []) {
    if (!isRecord(item)) continue;
    const topic = FINDING_TOPICS.find((t) => t === item.topic);
    const note = str(item.note, 3, 300);
    if (topic && note && !hasContactData(note)) unknowns.push({ topic, note });
  }
  const summary = str(raw.summary, 0, 900) ?? "";
  if (hasContactData(summary)) return { ok: false, reason: "contact_data_in_summary" };
  return {
    ok: true,
    value: { summary, findings, opportunities, unknowns, rejected: { count: rejected, reasons } },
  };
}
