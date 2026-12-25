import { describe, expect, it } from "vitest";
import {
  hasContactPattern,
  sanitizeProviderLead,
  sanitizeUrl,
  stripContactPatterns,
} from "../domain/people/sanitize";
import { email, JANE_EMAIL, PHONE_DASH, PHONE_INTL, PHONE_PAREN } from "./contactSamples";

describe("stripContactPatterns", () => {
  it("removes emails, phones and mailto links but keeps surrounding text", () => {
    const out = stripContactPatterns(
      `Reach Jane at ${JANE_EMAIL} or ${PHONE_PAREN} / ${PHONE_DASH} / ${PHONE_INTL}, Medical Director`,
    );
    expect(out).toBe("Reach Jane at or / / , Medical Director");
    expect(hasContactPattern(out)).toBe(false);
    expect(stripContactPatterns(`mailto:${email("a", "b.co")} now`)).toBe("now");
  });
  it("leaves dates and plain numbers alone", () => {
    expect(stripContactPatterns("Updated 2026-12-18, 116175 beneficiaries")).toBe(
      "Updated 2026-12-18, 116175 beneficiaries",
    );
  });
});

describe("sanitizeUrl", () => {
  it("keeps https, drops fragments, rejects the rest", () => {
    expect(sanitizeUrl("https://a.example/x#frag")).toBe("https://a.example/x");
    expect(sanitizeUrl("http://a.example")).toBeNull();
    expect(sanitizeUrl(`https://u:p${email("", "a.example")}`)).toBeNull();
    expect(sanitizeUrl(`https://a.example/${"x".repeat(600)}`)).toBeNull();
    expect(sanitizeUrl(`https://a.example/?e=${JANE_EMAIL}`)).toBeNull();
    expect(sanitizeUrl(5)).toBeNull();
  });
});

describe("sanitizeProviderLead", () => {
  const base = {
    name: "Jane Roe",
    title: "Medical Director",
    organization: "Acme ACO",
    profileUrl: "https://www.linkedin.com/in/jane-roe",
    sourceUrls: ["https://acme.example/team", "http://bad.example", "https://acme.example/team"],
    excerpt: "x".repeat(400),
    confidence: 0.87654,
  };
  it("keeps only allow-listed fields and caps lengths", () => {
    const r = sanitizeProviderLead({
      ...base,
      email: JANE_EMAIL,
      phone_number: PHONE_DASH,
      summary: "do not keep",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.lead).sort()).toEqual([
      "confidence",
      "excerpt",
      "name",
      "organization",
      "profileUrl",
      "sourceUrls",
      "title",
    ]);
    expect(r.droppedContactFields).toBe(2);
    expect(r.lead.sourceUrls).toEqual(["https://acme.example/team"]);
    expect(r.lead.excerpt).toHaveLength(280);
    expect(r.lead.confidence).toBe(0.88);
    expect(JSON.stringify(r.lead)).not.toContain("do not keep");
  });
  it("strips contact data embedded in text fields", () => {
    const r = sanitizeProviderLead({
      name: `Jane Roe ${JANE_EMAIL}`,
      title: `Director, call ${PHONE_DASH}`,
    });
    expect(r).toMatchObject({ ok: true, lead: { name: "Jane Roe", title: "Director, call" } });
  });
  it("rejects malformed leads", () => {
    expect(sanitizeProviderLead(null)).toEqual({ ok: false, reason: "not_object" });
    expect(sanitizeProviderLead({ name: "", title: "x" })).toEqual({
      ok: false,
      reason: "invalid_name",
    });
    expect(sanitizeProviderLead({ name: "n".repeat(130), title: "x" })).toEqual({
      ok: false,
      reason: "invalid_name",
    });
    expect(sanitizeProviderLead({ name: "Jane Roe", title: "t".repeat(201) })).toEqual({
      ok: false,
      reason: "invalid_title",
    });
  });
});
