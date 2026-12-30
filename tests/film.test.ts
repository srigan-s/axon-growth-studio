import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CAPABILITIES } from "../domain/capabilities";
import {
  DEMOS,
  type Demo,
  demoToSend,
  matchDemos,
  type PublicSource,
  readSource,
} from "../domain/examples";
import {
  allLines,
  buildFilm,
  captionAt,
  clipId,
  cue,
  FILM_SECONDS,
  type FilmSource,
  filmMatches,
  hasClip,
  pickQuotes,
  plain,
} from "../domain/film";
import { inWords, narrate, SCRIPTS } from "../domain/film-script";
import { PUBLISHED } from "../domain/published";
import { estimateValue, exampleInputs } from "../domain/value";

const OWN = { runsPerMonth: 10, hoursPerRun: 5, shareLow: 10, shareHigh: 30, hourlyRate: 80 };
const source = (key: string, over: Partial<FilmSource> = {}): FilmSource => ({
  key,
  title: `Title of ${key}`,
  url: `https://example.org/${key}`,
  sourceType: "publication",
  publishedAt: "2026-01-01",
  ...over,
});
const film = (
  capabilityKey: string,
  value?: typeof OWN,
  demo: ReturnType<typeof demoToSend> = null,
  sources: FilmSource[] = [],
) =>
  buildFilm({
    company: "Example Bio",
    opportunity: { capabilityKey, score: 70, observed: [], value },
    sources,
    demo,
  });
const spoken = (f: ReturnType<typeof film>, key: string) =>
  f.scenes.find((s) => s.key === key)?.lines.map((l) => l.text) ?? [];

/** A demo picked because two invented papers name its subject. */
const matched = (demo: Demo) => {
  const names = demo.subject;
  const proof = { title: "Paper", url: "https://example.org", date: null, quote: "Quote.", names };
  const rest = { fit: "subject", count: 2, working: 0, papers: true, work: null } as const;
  return { demo, match: { key: demo.key, ...rest, proof, also: null } };
};
const every = Object.keys(SCRIPTS).flatMap((k) =>
  [undefined, OWN].flatMap((own) => [
    film(k, own),
    ...DEMOS.flatMap((demo) => [film(k, own, { demo, match: null }), film(k, own, matched(demo))]),
  ]),
);

describe("demo video", () => {
  it("is never made for a competitor, or from a match someone dismissed", () => {
    const [first = "", second = ""] = Object.keys(SCRIPTS);
    const kept = { capabilityKey: second, review: "hypothesis" };
    const all = [
      { capabilityKey: first, review: "dismissed" },
      kept,
      { capabilityKey: "no_script", review: "accepted" },
    ];
    expect(filmMatches("prospect", all)).toEqual([kept]);
    expect(filmMatches("potential_competitor", all)).toEqual([]);
  });

  it("covers every workflow Axon can be pitched for, and refuses the rest", () => {
    const pitchable = CAPABILITIES.filter((c) => c.verificationStatus !== "not_documented");
    expect(Object.keys(SCRIPTS).sort()).toEqual(pitchable.map((c) => c.key).sort());
    expect(() => film("free_energy")).toThrow("No video");
  });

  it("is exactly two minutes, with sentences that never overlap and always have a recording", () => {
    for (const f of every) {
      expect(f.scenes.at(-1)?.end).toBe(FILM_SECONDS);
      let last = 0;
      for (const s of f.scenes) {
        expect(s.start).toBeGreaterThanOrEqual(last);
        for (const l of s.lines) {
          expect(l.start).toBeGreaterThan(last);
          expect(hasClip(l.text), l.text).toBe(true);
          last = l.end;
        }
        expect(s.end).toBeGreaterThanOrEqual(last);
        last = s.key === "end" ? last : s.end;
      }
      expect(f.scenes.at(-1)?.start).toBeCloseTo(FILM_SECONDS - 4.5, 6);
    }
  });

  it("ships one recording per sentence and no leftovers", () => {
    const folder = join(import.meta.dirname, "..", "public", "film");
    const ids = allLines().map(clipId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(readdirSync(folder).sort()).toEqual([...ids, "music"].map((id) => `${id}.mp3`).sort());
    expect(existsSync(join(folder, "music.mp3"))).toBe(true);
  });

  it("captions every word, in short pieces", () => {
    for (const f of every) {
      const said = f.scenes.flatMap((s) => s.lines.map((l) => l.text)).join(" ");
      expect(f.captions.map((c) => c.text).join(" ")).toBe(said);
      for (const c of f.captions) {
        expect(c.text.length).toBeLessThanOrEqual(66);
        expect(captionAt(f, (c.start + c.end) / 2)).toBe(c.text);
      }
    }
  });

  it("only names tools from the capability catalog", () => {
    for (const c of CAPABILITIES)
      for (const [, tool] of SCRIPTS[c.key]?.rows ?? [])
        if (tool) expect(c.integrations, `${c.key}: ${tool}`).toContain(tool);
  });

  it("says the same example numbers as the estimate", () => {
    const f = film("molecular_dynamics");
    expect(f.own).toBe(false);
    const said = f.scenes.flatMap((s) => s.lines.map((l) => l.text)).join(" ");
    expect(said).toContain("Four runs a month, at eight hands-on hours each, is thirty-two hours.");
    expect(said).toContain("about eight to fifteen thousand dollars a year");
    for (const key of Object.keys(SCRIPTS)) {
      const e = estimateValue(exampleInputs(key));
      const time = narrate(key, false, false).time.join(" ");
      expect(time).toContain(`about ${inWords(Math.round(e.hoursLow))} to `);
      expect(time).toContain(`${inWords(Math.round(e.hoursHigh))} hours, every month`);
    }
  });

  it("uses a team's own numbers without reading them out, and ignores empty ones", () => {
    const own = film("docking", OWN);
    expect(own.own).toBe(true);
    expect(own.estimate).toMatchObject({ hoursToday: 50, hoursLow: 5, hoursHigh: 15 });
    const said = (["time", "money"] as const).flatMap(
      (k) => own.scenes.find((s) => s.key === k)?.lines.map((l) => l.text) ?? [],
    );
    expect(said.join(" ")).not.toMatch(/\d|\bfive\b|\bfifteen\b/);
    expect(film("docking", { ...OWN, runsPerMonth: 0 }).own).toBe(false);
  });

  it("asks to confirm workflows Mirror Physics doesn't describe", () => {
    const text = (k: string) =>
      film(k)
        .scenes.flatMap((s) => s.lines.map((l) => l.text))
        .join(" ");
    expect(text("quantum_chemistry")).toContain("confirm the workflow first");
    expect(text("docking")).not.toContain("confirm the workflow first");
  });

  it("only speaks figures that are in the published quotes", () => {
    const line = (key: string) => narrate(key, false, false).proof.join(" ");
    expect(line("molecular_dynamics")).toContain("120 simulation setups in parallel");
    expect(PUBLISHED.parallel_md.quote).toContain("120 different configurations");
    expect(line("admet")).toContain("less than an hour");
    expect(PUBLISHED.property_models.quote).toContain("less than an hour");
    expect(line("generative_design")).toContain("5,000 molecules in under an hour");
    expect(PUBLISHED.design_run.quote).toContain("under an hour for 5,000 generated molecules");
    expect(line("orchestration")).toContain("about twelve tool calls");
    expect(PUBLISHED.tool_calls.quote).toContain("around 12 tool calls");
    for (const key of Object.keys(SCRIPTS))
      expect(line(key)).toMatch(/three times faster.*thirty percent cheaper/);
    expect(PUBLISHED.agent_benchmark.quote).toContain("3⨉ faster and 30% cheaper");
  });

  it("talks to the team, not about a customer", () => {
    for (const f of every) expect(JSON.stringify(f.pilot)).not.toMatch(/customer/i);
    expect(film("literature").pilot.task).toBe(
      "Answer five of your questions from a fixed public paper set",
    );
  });

  it("finds when a phrase is spoken", () => {
    const f = film("docking");
    const pilot = f.scenes.find((s) => s.key === "pilot");
    if (!pilot) throw new Error("no pilot scene");
    const at = cue(pilot, "two numbers");
    expect(at).toBeGreaterThan(pilot.lines[3]?.start ?? 0);
    expect(at).toBeLessThan(pilot.lines[3]?.end ?? 0);
    expect(cue(pilot, "not in the script")).toBe(pilot.start);
  });
});

describe("the public demo in the video", () => {
  const paper = (n: number, content: string, more: Partial<PublicSource> = {}) => ({
    title: `Fixture paper ${n}`,
    url: `https://example.org/${n}`,
    date: `2026-01-1${n}`,
    paper: true,
    content,
    ...more,
  });
  const made = (key: string, papers: PublicSource[], sources: FilmSource[] = []) =>
    film(key, undefined, demoToSend(key, matchDemos(papers.map(readSource))), sources);

  it("is the one picked from their papers, with the sentence that names it", () => {
    const f = made("docking", [
      paper(1, "We measured signalling at a GPCR in living cells."),
      paper(2, "Molecular docking against a G protein-coupled receptor. A second sentence."),
    ]);
    const q = f.demo?.quote;
    expect(f.demo?.demo).toMatchObject({ subject: "gpcr" });
    expect(f.demo?.why).toBe("2 of your papers mention GPCRs. One of those also mentions docking.");
    expect(q).toMatchObject({ source: "Fixture paper 2", url: "https://example.org/2" });
    expect(q?.text.slice(q.from, q.to)).toBe("G protein-coupled receptor");
    expect(spoken(f, "demo")[0]).toContain("Your public work mentions GPCRs");
  });

  it("changes with what the company publishes, and keeps the word in view in a long sentence", () => {
    const long = `${"Many samples were measured again, and ".repeat(6)}the structure prediction of a monoclonal antibody with AlphaFold agreed.`;
    const f = made("structure_prediction", [paper(1, long), paper(2, long)]);
    const q = f.demo?.quote;
    expect(f.demo?.demo).toMatchObject({ subject: "antibody" });
    expect(spoken(f, "demo")[0]).toContain("Your public work mentions antibodies");
    expect(q?.text.length).toBeLessThan(160);
    expect(q?.text.slice(q.from, q.to)).toBe("monoclonal antibody");
  });

  it("says where the sentence is from when it isn't a paper", () => {
    const url = "https://example.org/about";
    const f = made(
      "docking",
      [paper(1, "Our platform runs molecular docking on a GPCR.", { url, paper: false })],
      [source("about", { url, sourceType: "website" })],
    );
    expect(f.demo?.why).toBe("One of your public sources mentions both GPCRs and docking.");
    expect(f.demo?.quote?.sourceType).toBe("website");
  });

  it("is called a general example when their papers name nothing it covers", () => {
    const f = made("docking", [paper(1, "A survey of soil samples from three farms.")]);
    expect(f.demo).toMatchObject({ why: null, quote: null });
    expect(spoken(f, "demo")[0]).toBe("Here's a public demo of Axon doing this kind of work.");
  });

  it("is left out when none shows their work, and the video is still whole", () => {
    const f = made("retrosynthesis", []);
    expect(f.demo).toBeNull();
    expect(f.scenes.map((s) => s.key)).toEqual([
      "open",
      "evidence",
      "today",
      "axon",
      "proof",
      "time",
      "money",
      "pilot",
      "end",
    ]);
  });
});

describe("video quotes", () => {
  it("prefers the team's own words over titles and fragments, one per source", () => {
    const sources = [
      source("web", { sourceType: "website", publishedAt: null }),
      source("paper"),
      source("other"),
    ];
    const picked = pickQuotes(
      [
        { excerpt: "Title of paper", sourceKey: "paper" },
        { excerpt: "of poses by docking into the pocket", sourceKey: "other" },
        { excerpt: "We use molecular docking to rank our compounds.", sourceKey: "web" },
        { excerpt: "We use molecular docking to rank our compounds.", sourceKey: "web" },
        { excerpt: "Docking was impractical for this target.", sourceKey: "paper" },
      ],
      sources,
      ["docking"],
    );
    expect(picked[0]?.text).toBe("We use molecular docking to rank our compounds.");
    expect(picked.map((q) => q.source)).toEqual([
      "Title of web",
      "Title of paper",
      "Title of other",
    ]);
  });

  it("shortens long passages without changing a word and keeps the phrase in view", () => {
    const filler = "The compounds were measured in cells and then ranked by their activity. ";
    const text = `${filler.repeat(4)}We ran molecular docking on all of them, and compared the poses with known crystal structures of the same protein. ${filler.repeat(3)}`;
    const [q] = pickQuotes([{ excerpt: text, sourceKey: "a" }], [source("a")], ["docking"]);
    expect(q?.text.length).toBeLessThanOrEqual(196);
    expect(text).toContain(q?.text.replace(/^… | …$/g, "") ?? "missing");
    expect(q?.text.slice(q.from, q.to).toLowerCase()).toContain("docking");
  });

  it("removes markup but never dollar amounts", () => {
    expect(plain("&lt;i&gt;Anti&lt;/i&gt;viral &amp;amp; more")).toBe("Antiviral & more");
    expect(plain("$\\textit{de novo}$ design")).toBe("de novo design");
    expect(plain("raised $5 million, up from $3 million")).toBe(
      "raised $5 million, up from $3 million",
    );
  });

  it("drops a finding whose source is gone", () => {
    expect(pickQuotes([{ excerpt: "We dock.", sourceKey: "gone" }], [], ["docking"])).toEqual([]);
  });
});
