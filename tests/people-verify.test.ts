import { describe, expect, it } from "vitest";
import { classifySource } from "../domain/people/sources";
import {
  buildClaims,
  type FetchedPage,
  htmlToText,
  looksBinary,
  verifyLeadInPage,
} from "../domain/people/verify";
import { AVERY_EMAIL, PHONE_PAREN } from "./contactSamples";

const ACO = "Synthetic Demo ACO";
const PAGE = htmlToText(
  `<html><script>var x="Avery Testwell"</script><body><h1>Leadership</h1>
   <p>Avery Testwell, ACO Executive of the Synthetic Demo ACO. Contact ${AVERY_EMAIL} or ${PHONE_PAREN}.</p>
   <p>${"Filler text about the health system and its history. ".repeat(12)}</p><p>Pat Plain, Director of Quality at Parent Health System.</p></body></html>`,
);

describe("htmlToText and looksBinary", () => {
  it("drops scripts and tags and decodes entities", () => {
    expect(htmlToText("<p>A &amp; B</p><script>secret()</script>")).toBe("A & B");
  });
  it("detects PDFs and NUL bytes", () => {
    expect(looksBinary(new TextEncoder().encode("%PDF-1.7 ..."))).toBe(true);
    expect(looksBinary(new Uint8Array([104, 105, 0, 1]))).toBe(true);
    expect(looksBinary(new TextEncoder().encode("<html>"))).toBe(false);
  });
});

describe("verifyLeadInPage", () => {
  it("verifies name, title and ACO together; strips contact data from the excerpt", () => {
    const r = verifyLeadInPage({ name: "Avery Testwell", title: "ACO Executive" }, ACO, PAGE);
    expect(r.verification).toBe("verified");
    expect(r.namesAco).toBe(true);
    expect(r.excerpt).not.toMatch(/@|555/);
    expect(r.excerpt.length).toBeLessThanOrEqual(280);
  });
  it("verifies the person and title but not an ACO role when the window does not mention the ACO", () => {
    const r = verifyLeadInPage({ name: "Pat Plain", title: "Director of Quality" }, ACO, PAGE);
    expect(r).toMatchObject({ verification: "verified", namesAco: false });
  });
  it("does not verify a wrong title, a different first name, or a missing person", () => {
    expect(
      verifyLeadInPage({ name: "Avery Testwell", title: "Chief Financial Officer" }, ACO, PAGE)
        .verification,
    ).toBe("excerpt_not_found");
    expect(
      verifyLeadInPage({ name: "Blair Testwell", title: "ACO Executive" }, ACO, PAGE).verification,
    ).toBe("excerpt_not_found");
    expect(
      verifyLeadInPage({ name: "Nobody Here", title: "ACO Executive" }, ACO, PAGE).verification,
    ).toBe("excerpt_not_found");
    expect(
      verifyLeadInPage({ name: "Testwell", title: "ACO Executive" }, ACO, PAGE).verification,
    ).toBe("excerpt_not_found");
  });
  it("matches a hyphenated family name", () => {
    const text = "Jane Smith-Jones is the Medical Director of the ACO.";
    expect(
      verifyLeadInPage({ name: "Jane Smith-Jones", title: "Medical Director" }, ACO, text)
        .verification,
    ).toBe("verified");
  });
});

describe("buildClaims", () => {
  const site = "https://www.demo-aco.example/leadership";
  const kindOf = (u: string) => classifySource(u, [site])?.kind ?? null;
  const NOW = 1_000;
  const text = (t: string): FetchedPage => ({ format: "text", text: t });
  const base = (
    pages: Map<string, FetchedPage>,
    leads = [{ name: "Avery Testwell", title: "ACO Executive", sourceUrls: [site] }],
  ) => buildClaims({ leads, acoName: ACO, reportingUrl: site, pages, kindOf, now: NOW });

  it("a first-party page naming person, title and ACO gives a verified responsibility claim", () => {
    expect(base(new Map([[site, text(PAGE)]]))).toEqual([
      expect.objectContaining({
        leadIndex: 0,
        claimType: "responsibility",
        verification: "verified",
        url: site,
      }),
    ]);
  });
  it("without the ACO in the window the claim is only a role (cannot establish leadership)", () => {
    const claims = base(
      new Map([
        [site, text("Avery Testwell is ACO Executive at Parent Health System regional office.")],
      ]),
      [{ name: "Avery Testwell", title: "ACO Executive", sourceUrls: [site] }],
    );
    expect(claims[0]).toMatchObject({ claimType: "role", verification: "verified" });
  });
  it("PDF and failed pages are recorded as not machine-checkable, never verified", () => {
    expect(base(new Map([[site, { format: "pdf_or_binary" }]]))[0]?.verification).toBe(
      "unsupported_format",
    );
    expect(base(new Map([[site, { format: "failed" }]]))[0]?.verification).toBe(
      "page_not_retrieved",
    );
  });
  it("provider and third-party URLs are never checked; LinkedIn is recorded as not_checked", () => {
    const claims = base(new Map(), [
      {
        name: "Avery Testwell",
        title: "ACO Executive",
        sourceUrls: [
          "https://www.linkedin.com/in/synthetic-avery-testwell",
          "https://news.example.org/x",
        ],
      },
    ]);
    expect(claims.map((c) => c.verification)).toEqual(["not_checked", "not_checked"]);
  });
  it("the reporting page without a mention yields no claim, a cited page without a mention yields excerpt_not_found", () => {
    expect(
      base(new Map([[site, text("Nothing relevant here.")]]), [
        { name: "Avery Testwell", title: "ACO Executive", sourceUrls: [] },
      ]),
    ).toEqual([]);
    expect(base(new Map([[site, text("Nothing relevant here.")]]))[0]?.verification).toBe(
      "excerpt_not_found",
    );
  });
});
