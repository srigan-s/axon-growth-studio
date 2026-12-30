import { describe, expect, it } from "vitest";
import { CAPABILITIES } from "../domain/capabilities";
import {
  DEMOS,
  demoFor,
  demoLine,
  demoOf,
  isPaper,
  matchDemos,
  onDesign,
  type PublicSource,
  readSource,
  suggest,
  why,
} from "../domain/examples";
import { checkDraft, draftOutreach } from "../domain/outreach";

// Every paper below is invented.

const paper = (n: number, content: string, more: Partial<PublicSource> = {}) =>
  readSource({
    title: `Fixture paper ${n}`,
    url: `https://example.org/${n}`,
    date: `2026-01-${10 + n}`,
    paper: true,
    content,
    ...more,
  });
const best = (...readings: ReturnType<typeof paper>[]) => matchDemos(readings)[0];

describe("picking a public Axon demo from papers", () => {
  it("shows the GPCR demo to a team that publishes on GPCRs, with the sentence that says so", () => {
    const m = best(
      paper(1, "We describe a new assay. It measures signalling at a GPCR in living cells."),
      paper(2, "Molecular docking against a G protein-coupled receptor. A second sentence."),
    );
    expect(demoOf(m?.key ?? "")).toMatchObject({ subject: "gpcr" });
    expect(m).toMatchObject({
      key: "gpcr_rational_design",
      fit: "both",
      count: 2,
      working: 1,
      work: "docking",
      proof: {
        url: "https://example.org/2",
        quote: "Molecular docking against a G protein-coupled receptor.",
      },
    });
    expect(m && why(m)).toBe(
      "2 of their papers mention GPCRs. One of those also mentions docking.",
    );
  });

  it("suggests nothing when the papers name nothing a demo covers", () => {
    expect(matchDemos([])).toEqual([]);
    expect(matchDemos([paper(1, "A survey of soil samples from three farms.")])).toEqual([]);
  });

  it("does not take one passing mention, or small molecules alone, as a reason", () => {
    expect(matchDemos([paper(1, "Patients had already received a monoclonal antibody.")])).toEqual(
      [],
    );
    expect(
      matchDemos([1, 2, 3].map((n) => paper(n, `Small molecule number ${n} was made and tested.`))),
    ).toEqual([]);
    expect(
      best(...[1, 2].map((n) => paper(n, `We made monoclonal antibody number ${n}.`))),
    ).toMatchObject({ fit: "subject", count: 2, work: null });
  });

  it("only counts a paper from the check when it is about design work or a GPCR", () => {
    const counts = (content: string) => onDesign({ title: "Fixture", content });
    expect(counts("Docking of a monoclonal antibody.")).toBe(true);
    expect(counts("Candidates were tested for metabolic stability.")).toBe(true);
    expect(counts("A GPCR agonist in adults.")).toBe(true);
    expect(counts("Patients had already received a monoclonal antibody.")).toBe(false);
    expect(counts("A systematic literature review of monoclonal antibodies.")).toBe(false);
  });

  it("puts a demo on their own target before a general example of their work", () => {
    const readings = [
      paper(1, "We ran molecular dynamics of a membrane."),
      paper(2, "We ran molecular dynamics of a polymer."),
      paper(3, "A new view of GPCR signalling."),
    ];
    const [first] = matchDemos(readings);
    expect(demoOf(first?.key ?? "")?.subject).toBe("gpcr");
    expect(first).toMatchObject({ key: "glp1r", fit: "apart", work: "molecular_dynamics" });
    expect(first?.also?.url).toBe("https://example.org/2");
    expect(first && why(first)).toBe(
      "One of their papers mentions GPCRs, and 2 others mention molecular dynamics.",
    );
  });

  it("puts GPCRs first even from one paper, then the kind of drug most papers name", () => {
    const readings = [
      paper(1, "Molecular docking of a small molecule."),
      paper(2, "Molecular docking of another small molecule."),
      paper(3, "A monoclonal antibody modelled with AlphaFold."),
    ];
    const order = (of: typeof readings) =>
      suggest(matchDemos(of)).map((m) => demoOf(m.key)?.subject);
    expect(order(readings).slice(0, 2)).toEqual(["small_molecule", "antibody"]);
    expect(order([...readings, paper(4, "A new view of GPCR signalling.")])[0]).toBe("gpcr");
  });

  it("calls a demo a general example when they do the work but not on that kind of drug", () => {
    const m = best(paper(1, "We ran molecular dynamics of a membrane."));
    expect(m).toMatchObject({ key: "glp1r", fit: "work" });
    expect(m && why(m)).toBe(
      "One of their papers mentions molecular dynamics. This is a general example of that work.",
    );
    expect(demoFor("molecular_dynamics", m ? [m] : [])).toMatchObject({
      demo: { key: "glp1r" },
      match: null,
    });
  });

  it("counts a preprint and its journal version once, and gives the same answer in any order", () => {
    const readings = [
      paper(1, "Molecular docking to a GPCR."),
      paper(2, "Molecular docking to a GPCR.", { title: "Fixture Paper 1." }),
      paper(3, "ADMET prediction for a small molecule."),
      paper(4, "A monoclonal antibody and its structure prediction with AlphaFold."),
    ];
    const matches = matchDemos(readings);
    expect(matches[0]).toMatchObject({ count: 1, proof: { url: "https://example.org/2" } });
    expect(matchDemos([...readings].reverse())).toEqual(matches);
    expect(new Set(suggest(matches).map((m) => demoOf(m.key)?.subject))).toEqual(
      new Set(["gpcr", "antibody", "small_molecule"]),
    );
  });

  it("says public sources, not papers, when one of them is a grant", () => {
    const m = best(
      paper(1, "Molecular docking to a GPCR."),
      paper(2, "This grant studies a GPCR.", { paper: false }),
    );
    expect(m && why(m)).toMatch(/^2 of their public sources mention GPCRs\./);
  });

  it("never calls a data set a paper, and quotes one only when there is nothing better", () => {
    const url = "https://doi.org/10.5281/zenodo.1";
    const data = paper(9, "Molecular docking poses for a GPCR.", {
      url,
      paper: isPaper({ sourceType: "publication", url }),
    });
    const older = paper(1, "Molecular docking against a GPCR.");
    expect(best(data)?.proof.url).toBe(url);
    const m = best(data, older);
    expect(m?.proof.url).toBe(older.url);
    expect(m && why(m)).toBe("2 of their public sources mention both GPCRs and docking.");
  });

  it("quotes a paper about the subject before a newer one that only mentions it", () => {
    const about = paper(1, "The receptor moves as it binds.", { title: "A GPCR in two states" });
    const newer = paper(2, "Other targets could include at least one GPCR.");
    expect(best(about, newer)).toMatchObject({
      count: 2,
      proof: { url: about.url, quote: "A GPCR in two states" },
    });
    const says = "Each GPCR was measured in both of its states.";
    const older = paper(0, says, { title: "How a GPCR moves" });
    expect(best(about, newer, older)).toMatchObject({ proof: { url: older.url, quote: says } });
  });

  it("does not count a website's menu, and counts a line repeated on every page once", () => {
    const pages = (content: string) =>
      [1, 2, 3].map((n) => paper(n, content, { paper: false, date: null }));
    const banner = "Meet the team behind our GPCR platform this spring.";
    expect(matchDemos(pages("Platform\nGPCR design\nCareers"))).toEqual([]);
    expect(best(...pages(`Platform\n${banner}\nCareers`))).toMatchObject({
      count: 1,
      proof: { quote: banner },
    });
  });

  it("only links to Mirror Physics' own pages, once each, for tools in the catalog", () => {
    const known = new Set(CAPABILITIES.map((c) => c.key));
    expect(new Set(DEMOS.map((d) => d.url)).size).toBe(DEMOS.length);
    expect(new Set(DEMOS.map((d) => d.key)).size).toBe(DEMOS.length);
    for (const d of DEMOS) {
      for (const link of [d.url, d.image, d.page])
        expect(new URL(link).hostname).toMatch(/^(?:www|axon)\.mirrorphysics\.com$/);
      for (const key of d.shown) expect(known).toContain(key);
    }
    // Adding a tool to the catalog means looking for its demo.
    expect(CAPABILITIES.map((c) => c.key).filter((k) => !demoFor(k, []))).toEqual([
      "retrosynthesis",
      "free_energy",
    ]);
  });
});

describe("a demo in a message", () => {
  const url = "https://example.org/1";
  const matches = matchDemos([paper(1, "Molecular docking to a GPCR.")]);
  const link = demoOf("gpcr_rational_design")?.url ?? "";
  const write = (kind: Parameters<typeof draftOutreach>[0]["kind"]) =>
    draftOutreach({
      kind,
      orgName: "Fixture Bio",
      contactName: null,
      opportunity: {
        capabilityKey: "docking",
        title: "Molecular docking",
        integration: "Axon could prepare the receptor.",
        validate: ["Who prepares receptors?", "How are poses recorded?"],
        observed: [
          { ref: "c1", sourceKey: "openalex:1", statement: "", excerpt: "", publishedAt: null },
        ],
      } as unknown as Parameters<typeof draftOutreach>[0]["opportunity"],
      sources: [{ key: "openalex:1", title: "Fixture paper 1", url, publishedAt: null }],
      demo: demoLine("docking", matches),
    });

  it("adds the link and passes the checks", () => {
    const d = write("pilot_invitation");
    expect(d.body).toContain(
      `There is also a public example of Axon doing work like this on a GPCR: ${link}`,
    );
    expect(checkDraft(d, [url])).toEqual([]);
  });

  it("keeps to the tool in the message, unless another demo is on a GPCR they work on", () => {
    expect(demoLine("admet", matches)).toBe(
      `There is also a public example of Axon at work on a GPCR: ${link}`,
    );
    const antibody = matchDemos([paper(1, "A monoclonal antibody modelled with AlphaFold.")]);
    for (const other of [antibody, []])
      expect(demoLine("admet", other)).toMatch(/^There is .* doing work like this: https:/);
    expect(demoLine("free_energy", antibody)).toMatch(/ of Axon at work on an antibody: https:/);
    expect(demoLine("free_energy", [])).toBeNull();
  });

  it("keeps the questions under the line that introduces them", () => {
    const { body } = write("discovery_meeting");
    expect(body).toMatch(/I would mainly like to ask:\n\n- Who prepares receptors\?/);
    expect(body.indexOf(link)).toBeGreaterThan(body.indexOf("How are poses recorded?"));
  });

  it("is not evidence about them, so it can't be the only link", () => {
    const body = `Hello, this is a public example of Axon at work: ${link}. Would you like to try it?`;
    expect(checkDraft({ subject: "Hi", body }, [url])).toMatchObject([
      { message: "Cites no source" },
    ]);
  });
});
