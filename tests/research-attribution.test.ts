import { describe, expect, it } from "vitest";
import { checkKey, makeAssessor } from "../domain/research/assess";
import { classifyAttribution } from "../domain/research/attribution";
import { assessFindings } from "../domain/research/evidence";
import type { Finding } from "../domain/research/types";

const subject = {
  externalId: "A9999",
  name: "Meridian Health Collaborative ACO",
  participantNames: ["SAMPLE FAMILY MEDICINE PC"],
};
const RUN = "2026-12-21T12:00:00.000Z";

type Src = { title?: string; url?: string; excerpt?: string };
const finding = (statement: string, src: Src, over: Partial<Finding> = {}): Finding => ({
  id: "f1",
  kind: "fact",
  topic: "readiness",
  signal: "technology_initiative",
  statement,
  evidenceDate: "2026-06",
  confidence: "medium",
  sources: [
    {
      url: src.url ?? "https://news.example.test/article",
      title: src.title ?? "An article",
      retrievedAt: RUN,
      excerpt: src.excerpt ?? "an excerpt that was found on the page",
    },
  ],
  ...over,
});
const attribution = (f: Finding) => classifyAttribution(f, subject).attribution;

describe("attribution rests on the source evidence, not on the statement alone", () => {
  it("parent-system evidence that mentions the ACO only in a disclaimer is not direct", () => {
    // The statement disclaims the ACO by name and by ID; the cited source is about the parent system.
    const byId = finding(
      "Context only: Meridian Health system-wide rollout, not specific to A9999.",
      {
        title: "Meridian Health expands its data platform",
        excerpt: "Meridian Health said the platform is live",
      },
    );
    const byName = finding(
      "This concerns the Meridian Health system, not Meridian Health Collaborative ACO itself.",
      {
        title: "Meridian Health expands its data platform",
        excerpt: "Meridian Health said the platform is live",
      },
    );
    for (const f of [byId, byName]) {
      expect(attribution(f)).toBe("parent_affiliate");
      expect(classifyAttribution(f, subject).basis).toMatch(/no cited source does/);
    }
  });

  it("is ineligible end to end even when verified, dated and signalled", () => {
    const f = finding("Context only: Meridian Health system-wide rollout, not specific to A9999.", {
      title: "Meridian Health expands its data platform",
    });
    const checks = new Map([[checkKey("f1", f.sources[0]?.url ?? ""), "verified" as const]]);
    const a = assessFindings(
      {
        summary: "",
        findings: [f],
        opportunities: [],
        unknowns: [],
        rejected: { count: 0, reasons: [] },
      },
      makeAssessor(subject, checks),
    );
    expect(a.f1?.eligible).toBe(false);
  });

  it("legitimate direct evidence: the ACO named in a source URL or excerpt", () => {
    expect(
      attribution(
        finding("The ACO launched a program.", {
          url: "https://www.example.test/meridian-health-collaborative-aco/quality",
        }),
      ),
    ).toBe("direct");
    expect(
      attribution(
        finding("The ACO launched a program.", {
          excerpt: "Meridian Health Collaborative ACO launched its program in June",
        }),
      ),
    ).toBe("direct");
    expect(
      attribution(
        finding("The ACO launched a program.", {
          excerpt: "ACO A9999 reported that its program launched in June",
        }),
      ),
    ).toBe("direct");
  });

  it("a model-supplied source title alone never establishes attribution", () => {
    const byName = finding("The ACO launched a program.", {
      title: "Meridian Health Collaborative ACO news",
    });
    const byId = finding("The ACO launched a program.", { title: "Report on A9999" });
    const byParticipant = finding("A practice launched a program.", {
      title: "Sample Family Medicine PC news",
    });
    for (const f of [byName, byId, byParticipant]) {
      expect(["direct", "participant"]).not.toContain(attribution(f));
    }
  });

  it("legitimate participant evidence: a CMS-listed participant named in the source", () => {
    const f = finding("A participant practice adopted a scheduling tool.", {
      excerpt: "Sample Family Medicine PC adopts new scheduling tool",
    });
    expect(attribution(f)).toBe("participant");
    expect(classifyAttribution(f, subject).basis).toMatch(/SAMPLE FAMILY MEDICINE PC/i);
  });

  it("a participant named only in the statement does not qualify", () => {
    expect(
      attribution(
        finding("Sample Family Medicine PC adopted a scheduling tool.", { title: "Practice news" }),
      ),
    ).not.toMatch(/^(direct|participant)$/);
  });
});

describe("ambiguous attribution never qualifies", () => {
  const qualifies = (f: Finding) => ["direct", "participant"].includes(attribution(f));

  it("the statement names the ACO but the source names nobody", () => {
    const f = finding("Meridian Health Collaborative ACO announced a technology program.", {});
    expect(qualifies(f)).toBe(false);
  });

  it("the source names the ACO alongside a different program", () => {
    const f = finding("Meridian Health Collaborative ACO runs a Medicaid managed care program.", {
      excerpt: "Meridian Health Collaborative ACO Medicaid program",
    });
    expect(qualifies(f)).toBe(false);
  });

  it("a program-wide statement is context even if the ACO appears in the source", () => {
    const f = finding("Every participating ACO met the reporting requirements nationwide.", {
      excerpt: "Meridian Health Collaborative ACO listed in CMS release",
    });
    expect(qualifies(f)).toBe(false);
  });

  it("a source that names no related organization is unresolved", () => {
    expect(attribution(finding("A health system launched a program.", {}))).toBe("unresolved");
  });

  it("a model label can demote but never promote", () => {
    const promote = finding("A health system launched a program.", {});
    expect(classifyAttribution({ ...promote, attribution: "direct" }, subject).attribution).toBe(
      "unresolved",
    );
    const demote = finding("The ACO launched a program.", {
      excerpt: "Meridian Health Collaborative ACO news",
    });
    expect(classifyAttribution({ ...demote, attribution: "context" }, subject).attribution).toBe(
      "context",
    );
  });
});

describe("the source that names the ACO must itself be verified", () => {
  const resultOf = (findings: Finding[]) => ({
    summary: "",
    findings,
    opportunities: [],
    unknowns: [],
    rejected: { count: 0, reasons: [] },
  });
  const named = (url: string, excerpt: string) => ({
    url,
    title: "t",
    retrievedAt: RUN,
    excerpt,
  });
  const run = (
    f: Finding,
    outcomes: Record<string, "verified" | "excerpt_not_found" | "page_not_retrieved">,
  ) => {
    const checks = new Map(Object.entries(outcomes).map(([url, o]) => [checkKey("f1", url), o]));
    return assessFindings(resultOf([f]), makeAssessor(subject, checks)).f1;
  };
  const A = "https://site-a.example.test/page";
  const B = "https://site-b.example.test/page";
  const base = finding("The ACO adopted a tool.", {});

  it("is eligible when the naming excerpt is verified", () => {
    const f = { ...base, sources: [named(A, "Meridian Health Collaborative ACO adopted a tool")] };
    const a = run(f, { [A]: "verified" });
    expect(a?.attribution.corroborated).toBe(true);
    expect(a?.eligible).toBe(true);
  });

  it("is not eligible when the naming excerpt was not verified, even though the label reads direct", () => {
    const f = { ...base, sources: [named(A, "Meridian Health Collaborative ACO adopted a tool")] };
    const a = run(f, { [A]: "excerpt_not_found" });
    expect(a?.attribution.attribution).toBe("direct");
    expect(a?.attribution.corroborated).toBe(false);
    expect(a?.eligible).toBe(false);
  });

  it("a verified source that does not name the ACO cannot vouch for an unverified one that does", () => {
    const f = {
      ...base,
      sources: [
        named(A, "A tool was adopted by a health system"),
        named(B, "Meridian Health Collaborative ACO adopted a tool"),
      ],
    };
    const a = run(f, { [A]: "verified", [B]: "page_not_retrieved" });
    expect(a?.verification.outcome).toBe("verified");
    expect(a?.eligible).toBe(false);
  });

  it("a name carried by the URL counts once that page's excerpt is verified", () => {
    const url = "https://example.test/meridian-health-collaborative-aco/news";
    const f = { ...base, sources: [named(url, "A tool was adopted last quarter")] };
    expect(run(f, { [url]: "verified" })?.eligible).toBe(true);
    expect(run(f, { [url]: "page_not_retrieved" })?.eligible).toBe(false);
  });

  it("a name that appears only in the title never makes a fact eligible", () => {
    const f = {
      ...base,
      sources: [
        {
          ...named(A, "A tool was adopted last quarter"),
          title: "Meridian Health Collaborative ACO",
        },
      ],
    };
    expect(run(f, { [A]: "verified" })?.eligible).toBe(false);
  });
});
