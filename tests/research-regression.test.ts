import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { loadPreview } from "../app/_lib/devPreview";
import { DEFAULT_POLICY_KEY } from "../domain/qualification/config";
import { checkKey, makeAssessor } from "../domain/research/assess";
import { classifyAttribution } from "../domain/research/attribution";
import { assessFindings, evidenceFrom, publisherOf } from "../domain/research/evidence";
import type { ResearchResult } from "../domain/research/types";
import { excerptInPage, verifyExcerpt } from "../domain/research/verification";

process.env.GS_DEV_PREVIEW = "1";
type Rec = { completedAt: string; result: ResearchResult };
const rec = (id: string) => JSON.parse(readFileSync(`fixtures/research/${id}.json`, "utf8")) as Rec;
const checks = JSON.parse(readFileSync("fixtures/research/verification.json", "utf8"))
  .checks as Record<string, { findingId: string; url: string; outcome: never }[]>;
let preview: Awaited<ReturnType<typeof loadPreview>>;
beforeAll(async () => {
  preview = await loadPreview();
});
const assessorFor = (id: string) => {
  const d = preview.details.get(id);
  if (!d) throw new Error("no detail");
  return makeAssessor(
    { externalId: id, name: d.organization.name, participantNames: d.participants.names },
    new Map((checks[id] ?? []).map((r) => [checkKey(r.findingId, r.url), r.outcome])),
  );
};
const allSourced = () => ({
  attribution: { attribution: "direct" as const, basis: "v1" },
  verification: { outcome: "verified" as const, url: null },
});

describe("policy v2 re-evaluates the three recorded research runs (history is not rewritten)", () => {
  it("A1033: only direct, verified facts qualify; parent-system and CMS-wide facts do not", () => {
    const a = assessFindings(rec("A1033").result, assessorFor("A1033"));
    expect(a.f1?.attribution.attribution).toBe("parent_affiliate");
    expect(a.f6?.attribution.attribution).toBe("context"); // "MSSP saved $2.5B" is program-wide, even though it mentions A1033
    expect(a.f4?.eligible).toBe(false); // excerpt not found in the source
    expect(a.f5?.eligible).toBe(false); // page content never retrieved
    expect(
      Object.entries(a)
        .filter(([, x]) => x.eligible)
        .map(([k]) => k),
    ).toEqual(["f2", "f3"]);
    const v1 = evidenceFrom("r", rec("A1033").completedAt, rec("A1033").result, allSourced);
    const v2 = evidenceFrom(
      "r",
      rec("A1033").completedAt,
      rec("A1033").result,
      assessorFor("A1033"),
    );
    expect(v1.facts.length).toBe(6);
    expect(v2.facts.map((f) => f.topic).sort()).toEqual(["context", "readiness"]);
  });
  it("A4641 Mass General Brigham: system, Medicaid-ACO and unverified evidence never qualify", () => {
    const a = assessFindings(rec("A4641").result, assessorFor("A4641"));
    expect(a.f6?.attribution.attribution).not.toBe("direct"); // Medicaid ACO, not the MSSP ACO
    expect(Object.values(a).some((x) => x.eligible)).toBe(false);
    const v2 = evidenceFrom(
      "r",
      rec("A4641").completedAt,
      rec("A4641").result,
      assessorFor("A4641"),
    );
    expect(v2.facts).toHaveLength(0);
  });
  it("A2542 Baylor Scott & White: parent-system and unverified evidence never qualify", () => {
    const a = assessFindings(rec("A2542").result, assessorFor("A2542"));
    expect(Object.values(a).filter((x) => x.eligible)).toHaveLength(0);
    expect(a.f3?.attribution.attribution).toBe("parent_affiliate");
  });
  it("the displayed qualification no longer reaches high coverage on research that lacks direct evidence", () => {
    for (const id of ["A2542", "A4641"]) {
      const q = preview.details.get(id)?.qualification;
      expect(q?.coverage).toBeLessThan(70);
      expect(q?.policyVersion).toBe(DEFAULT_POLICY_KEY);
      expect(q?.disposition.key).toBe("research_required");
    }
    expect(preview.details.get("A1033")?.qualification.coverage).toBeLessThan(100);
  });
});

describe("attribution and verification rules", () => {
  const subject = {
    externalId: "A9999",
    name: "Example Health ACO, LLC",
    participantNames: ["Riverbend Family Medicine PC"],
  };
  const f = (statement: string, url = "https://example.org/p", excerpt = "") => ({
    statement,
    sources: [{ url, title: "t", retrievedAt: "x", excerpt }],
  });
  it("a model label can demote but never promote", () => {
    expect(
      classifyAttribution(
        { ...f("Example Health ACO, LLC launched a program."), attribution: "context" },
        subject,
      ).attribution,
    ).toBe("context");
    expect(
      classifyAttribution(
        { ...f("Some unrelated organization launched a program."), attribution: "direct" },
        subject,
      ).attribution,
    ).toBe("unresolved");
  });
  it("matches a CMS-listed participant, and separates other programs from MSSP", () => {
    expect(
      classifyAttribution(
        // The participant must be named by the source itself, not only by the model's statement.
        f(
          "Riverbend Family Medicine announced a new care model.",
          undefined,
          "Riverbend Family Medicine PC announced a new care model.",
        ),
        subject,
      ).attribution,
    ).toBe("participant");
    expect(
      classifyAttribution(f("Example Health ACO runs a Medicaid ACO, not the MSSP ACO."), subject)
        .attribution,
    ).toBe("parent_affiliate");
    expect(
      classifyAttribution(f("Example Health ACO joined the Medicare Advantage network."), subject)
        .attribution,
    ).toBe("parent_affiliate");
  });
  it("excerpt verification: exact, light reformat, and fabricated", () => {
    const page =
      "The Board announced that value-based care coordination across practices is a 2026 priority for the organization.";
    expect(
      excerptInPage("value-based care coordination across practices is a 2026 priority", page),
    ).toBe(true);
    expect(
      excerptInPage(
        "The Board “announced” that value based care coordination across practices",
        page,
      ),
    ).toBe(true);
    expect(
      excerptInPage("the organization will triple its informatics headcount next quarter", page),
    ).toBe(false);
    expect(verifyExcerpt("anything four words long", null)).toBe("page_not_retrieved");
    expect(verifyExcerpt("anything four words long", "x", "pdf_or_binary")).toBe(
      "unsupported_format",
    );
  });
  it("same publisher or near-duplicate wording is one independence group", () => {
    expect(publisherOf("advocatehealth.com")).toBe(
      publisherOf("news.advocatehealth.org".split(".").slice(-2).join(".")),
    );
  });
});
