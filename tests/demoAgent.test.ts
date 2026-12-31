import { describe, expect, it } from "vitest";
import {
  type CHECKS,
  claimsOf,
  entriesOf,
  findDemos,
  type Model,
  matchesOf,
  QUESTIONS,
  type Question,
  readAnswers,
  type Step,
} from "../domain/demoAgent";
import { demoOf, type PublicSource, spot, suggest, why } from "../domain/examples";
import { openLibrary } from "../domain/library";

// Every paper and every answer below is invented. No model runs here.

const paper = (n: number, content: string, more: Partial<PublicSource> = {}): PublicSource => ({
  title: `Fixture paper ${n}`,
  url: `https://example.org/${n}`,
  date: `2026-01-${10 + n}`,
  paper: true,
  content,
  ...more,
});
/** Older papers about something else. With 30 of them there are too many to read all. */
const filler = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    paper(-i - 1, `Soil sample ${i} from one farm.`, { date: "2020-01-01" }),
  );

/** What the pretend model says. Papers are known by their number, the 7 in "Fixture paper 7". */
interface Script {
  /** The calls of each turn of the search. After the last one it asks to finish. */
  search?: [name: string, input: unknown][][];
  read?: Record<number, Partial<Record<Question, string>>>;
  /** Turns a yes down. */
  no?: (question: Question, paper: number) => keyof typeof CHECKS | null;
}
const KEYS = Object.keys(QUESTIONS) as Question[];
const search = (...queries: string[]): [string, unknown] => ["search_papers", { queries }];
const open = (...papers: string[]): [string, unknown] => ["open_papers", { papers }];
const finish: [string, unknown] = ["finish", {}];
/** Enough searches for it to be allowed to finish. */
const FIVE = search("kinase", "ghrelin", "mimetic", "assay", "docking");
/** On a receptor, in words that no search starts with. */
const HIDDEN = "A ghrelin mimetic woke mice.";

function fake({ search: turns = [], read = {}, no }: Script) {
  const asked: Parameters<Model>[0][] = [];
  let turn = 0;
  const model: Model = async (ask) => {
    asked.push({ ...ask, turns: [...ask.turns] });
    const said = String(ask.turns[0]?.content);
    const n = Number(/Fixture paper (-?\d+)/.exec(said)?.[1]);
    const text = (t: string) => ({ content: t, calls: [], text: t });
    if (ask.job === "read")
      return text(
        KEYS.map((q, i) => {
          const words = read[n]?.[q];
          return `${i + 1}. ${words ? `YES: "${words}"` : "NO"}`;
        }).join("\n"),
      );
    if (ask.job === "check") {
      const question = KEYS.find((q) => said.includes(QUESTIONS[q].ask));
      if (question) return text(no?.(question, n) === "other" ? "NO" : "YES");
      return text(KEYS.some((q) => no?.(q, n) === "mention") ? "MENTION" : "OWN");
    }
    const calls = (turns[turn++] ?? [finish]).map(([name, input], i) => ({
      id: `call-${turn}-${i}`,
      name,
      input,
    }));
    return { content: calls, calls, text: "" };
  };
  /** What the search was told after each of its turns. */
  const told = () =>
    (asked.filter((a) => a.job === "search").at(-1)?.turns ?? [])
      .filter((t) => Array.isArray(t.content) && t.role === "user")
      .map((t) => JSON.stringify(t.content));
  return { model, asked, told };
}
const run = async (
  papers: PublicSource[],
  script: Script,
  onStep: (s: Step) => Promise<boolean> = async () => true,
) => {
  const f = fake(script);
  const library = openLibrary(papers);
  const outcome = await findDemos({ who: "Fixture Bio", library, model: f.model, onStep });
  return { ...outcome, ...f };
};

describe("an agent that looks for the demo closest to a team's papers", () => {
  it("reads all papers of a small team and keeps the exact words behind the demo it picks", async () => {
    const { picks, steps, read } = await run(
      [
        paper(1, "We looked at mice. An agonist of the orexin\u2011receptor woke them. They ran."),
        paper(2, "A survey of soil."),
      ],
      { read: { 1: { gpcr: "agonist of the orexin-receptor" } } },
    );
    expect(picks).toEqual([
      {
        demo: "gpcr_rational_design",
        question: "gpcr",
        title: "Fixture paper 1",
        url: "https://example.org/1",
        date: "2026-01-11",
        paper: true,
        quote: "An agonist of the orexin\u2011receptor woke them.",
        words: "agonist of the orexin\u2011receptor",
        count: 1,
      },
    ]);
    expect(steps.map((s) => s.kind)).toEqual(["read", "read", "check"]);
    expect(steps.at(-1)).toEqual({
      kind: "check",
      question: "gpcr",
      url: "https://example.org/1",
      words: "agonist of the orexin\u2011receptor",
      no: null,
    });
    expect(read).toBe(2);
  });

  it("starts a long list with the same searches for every team, and reads what comes closest", async () => {
    const papers = [
      paper(1, "An agonist of the orexin receptor."),
      paper(2, "A nanobody that holds on."),
      paper(3, "A stapled peptide."),
      paper(4, "One aptamer."),
      paper(5, HIDDEN),
      ...filler(30),
    ];
    const { steps, asked, read } = await run(papers, { read: { 1: { gpcr: "orexin receptor" } } });
    const first = asked.findIndex((a) => a.job === "search");
    expect(asked.slice(0, first).filter((a) => a.job === "read")).toHaveLength(4);
    expect(read).toBe(4);
    expect(steps.slice(0, 5)).toMatchObject([
      { query: "GPCR", found: 0 },
      { query: "receptor agonist", found: 1 },
      { query: "receptor antagonist", found: 0 },
      { query: "antibody", found: 0 },
      { query: "nanobody", found: 1 },
    ]);
    // The search is told what came out.
    expect(String(asked[first]?.turns[0]?.content)).toContain('GPCRs ("orexin receptor")');
  });

  it("goes on to search a long list in its own words", async () => {
    const { picks, steps } = await run([paper(1, HIDDEN), ...filler(30)], {
      search: [[FIVE], [open("P1")]],
      read: { 1: { gpcr: "ghrelin mimetic" } },
    });
    expect(steps).toContainEqual({ kind: "search", query: "ghrelin", found: 1 });
    expect(picks).toMatchObject([{ demo: "gpcr_rational_design", words: "ghrelin mimetic" }]);
  });

  it("drops a yes whose words are not in the paper", async () => {
    const { picks, steps, asked } = await run([paper(1, "A survey of soil.")], {
      read: { 1: { gpcr: "a potent agonist", antibody: "soil antibodies from farms" } },
    });
    expect(picks).toEqual([]);
    expect(steps.some((s) => s.kind === "check")).toBe(false);
    expect(asked.some((a) => a.job === "check")).toBe(false);
  });

  it("drops a yes that a second look turns down, and says why", async () => {
    const papers = [paper(1, HIDDEN), paper(2, "Docking is often used elsewhere."), ...filler(30)];
    const { picks, steps, told } = await run(papers, {
      search: [[FIVE], [open("P1", "P2")]],
      read: { 1: { gpcr: "ghrelin" }, 2: { binding: "Docking" } },
      no: (question) => (question === "gpcr" ? "other" : "mention"),
    });
    expect(picks).toEqual([]);
    expect(steps.flatMap((s) => (s.kind === "check" ? [[s.question, s.no]] : [])).sort()).toEqual([
      ["binding", "mention"],
      ["gpcr", "other"],
    ]);
    expect(told()[1]).toContain("P2: nothing that fits a demo");
    expect(told()[1]).toContain("Fits so far, with the number of papers: nothing.");
  });

  it("does not call the drug or receptor in a paper's title background", async () => {
    const picked = async (title: string, question: Question, words: string) => {
      const { picks, steps } = await run(
        [paper(1, `Mice slept. ${words} Then they ran.`, { title })],
        {
          read: { 1: { [question]: words } },
          no: () => "mention",
        },
      );
      expect(steps.filter((s) => s.kind === "check")).toHaveLength(1);
      return picks.length === 1;
    };
    const what = "OX2 is a G protein-coupled receptor.";
    expect(await picked("Fixture paper 1 on OX2 in mice", "gpcr", what)).toBe(true);
    expect(await picked("Fixture paper 1 on an antibody", "antibody", "Antibodies bind.")).toBe(
      true,
    );
    expect(await picked("Fixture paper 1 on a receptor in mice", "gpcr", what)).toBe(false);
    expect(await picked("Fixture paper 1 on docking", "binding", "Docking is common.")).toBe(false);
  });

  it("takes an unclear answer from the second look as a no", async () => {
    const { model } = fake({ read: { 1: { rna: "aptamer" } } });
    const { picks } = await findDemos({
      who: "Fixture Bio",
      library: openLibrary([paper(1, "We made an aptamer.")]),
      model: async (ask) =>
        ask.job === "check" ? { content: "", calls: [], text: "Hard to say." } : model(ask),
    });
    expect(picks).toEqual([]);
  });

  it("puts their kind of drug before a kind of work that more papers do", async () => {
    const papers = [
      paper(1, "We dock molecules into an enzyme."),
      paper(2, "Docking again."),
      paper(3, "Text about the study.", { title: "Fixture paper 3 on a cyclic peptide" }),
    ];
    const { picks } = await run(papers, {
      read: {
        1: { binding: "We dock molecules" },
        2: { binding: "Docking" },
        3: { peptide: "cyclic peptide" },
      },
    });
    expect(picks.map((p) => [p.demo, p.count])).toEqual([
      ["macrocyclic_peptide_rational_design", 1],
      ["small_molecule_rational_design", 2],
    ]);
  });

  it("puts a kind of drug last when one paper names it once, unless it is a GPCR", async () => {
    const first = async (question: Question, words: string, content: string) => {
      const { picks } = await run([paper(1, "We dock molecules."), paper(2, content)], {
        read: { 1: { binding: "dock molecules" }, 2: { [question]: words } },
      });
      return demoOf(picks[0]?.demo ?? "")?.subject;
    };
    const once = "Protein tools. An antibody served as one of the tests.";
    expect(await first("antibody", "antibody", once)).toBe("small_molecule");
    expect(await first("antibody", "antibody", `${once} The antibody held.`)).toBe("antibody");
    expect(await first("gpcr", "GPCRs", "Protein tools. We made GPCRs for the tests.")).toBe(
      "gpcr",
    );
  });

  it("shows one demo for each kind before a second for any, and the kind with more papers first", async () => {
    const kinds = async (on: [Question, string][]) => {
      const { picks } = await run(
        on.map(([, words], i) => paper(i + 1, `We made it. ${words} worked.`)),
        { read: Object.fromEntries(on.map(([q, words], i) => [i + 1, { [q]: words }])) },
      );
      return picks.map((p) => demoOf(p.demo)?.subject);
    };
    const antibodies: [Question, string][] = [
      ["antibody", "The antibody structure"],
      ["antibody", "An antibody drug conjugate"],
      ["antibody", "The antibody"],
    ];
    const peptides: [Question, string][] = Array(2).fill(["peptide", "A cyclic peptide"]);
    const receptors: [Question, string][] = Array(2).fill(["gpcr", "An orexin agonist"]);
    const receptor = receptors.slice(1);
    const aptamers: [Question, string][] = Array(2).fill(["rna", "An aptamer"]);
    // Four at most, so there is room for a second one on antibodies.
    expect(await kinds([...antibodies, ...peptides, ...receptor])).toEqual([
      "antibody",
      "antibody",
      "peptide",
      "gpcr",
    ]);
    expect(await kinds([...antibodies, ...peptides, ...receptor, ...aptamers])).toEqual([
      "antibody",
      "nucleic_acid",
      "peptide",
      "gpcr",
    ]);
    expect(await kinds([...peptides, ...receptors])).toEqual(["gpcr", "peptide"]);

    // A kind of work goes first only when it is most of what the team publishes.
    const safety = (n: number): [Question, string][] => Array(n).fill(["safety", "Its toxicity"]);
    expect((await kinds([...antibodies, ...safety(4)]))[0]).toBe("antibody");
    expect((await kinds([...antibodies, ...safety(6)]))[0]).toBe("small_molecule");
    expect((await kinds([...antibodies, ...peptides, ...receptors, ...safety(6)]))[0]).toBe(
      "antibody",
    );
  });

  it("does not put one paper on a kind of drug before many on small molecules, unless it is a GPCR", async () => {
    const work: Question[] = ["safety", "safety", "safety", "design", "design", "design"];
    const first = async (question: Question, words: string, small: Question[]) => {
      const text = (q: Question) => (q === "safety" ? "Its toxicity" : "We designed inhibitors");
      const on: [Question, string][] = [
        [question, words],
        ...small.map((q) => [q, text(q)] as [Question, string]),
      ];
      const { picks } = await run(
        on.map(([, w], i) =>
          paper(i + 1, `We made it. ${w} worked.`, i ? {} : { title: `Fixture paper 1. ${w}` }),
        ),
        { read: Object.fromEntries(on.map(([q, w], i) => [i + 1, { [q]: w }])) },
      );
      const subjects = picks.map((p) => demoOf(p.demo)?.subject);
      expect(subjects).toContain(question === "gpcr" ? "gpcr" : "peptide");
      return subjects[0];
    };
    expect(await first("peptide", "A cyclic peptide", work)).toBe("small_molecule");
    expect(await first("peptide", "A cyclic peptide", work.slice(1))).toBe("peptide");
    expect(await first("gpcr", "An orexin agonist", work)).toBe("gpcr");
  });

  it("shows the paper that is mainly about a receptor before a newer one that names another", async () => {
    const { picks } = await run(
      [
        paper(1, "We tried it on an orexin receptor.", { title: "Fixture paper 1 on ghrelin" }),
        paper(2, "We made an agonist of the dopamine receptor."),
      ],
      { read: { 1: { gpcr: "ghrelin" }, 2: { gpcr: "dopamine receptor" } } },
    );
    expect(picks).toMatchObject([{ url: "https://example.org/1", count: 2 }]);
  });

  it("sends it back once when it wants to stop before it has searched on its own", async () => {
    const { told, asked } = await run(filler(30), { search: [[search("docking")], [finish]] });
    expect(told()[1]).toContain("Not yet.");
    expect(asked.filter((a) => a.job === "search")).toHaveLength(3);
  });

  it("finds nothing when nothing fits, which is not an error", async () => {
    const outcome = await run(filler(30), { search: [[FIVE], [open("P1", "P2")], [finish]] });
    expect(outcome).toMatchObject({ picks: [], read: 2 });
  });

  it("answers a wrong id, a wrong tool and wrong input, and goes on", async () => {
    const { told, picks } = await run([paper(1, HIDDEN), ...filler(30)], {
      search: [
        [open("P99")],
        [["delete_everything", {}]],
        [FIVE, ["search_papers", { queries: "ghrelin" }]],
        [open("P1")],
      ],
      read: { 1: { gpcr: "ghrelin" } },
    });
    const said = told();
    expect(said[0]).toContain("There is no paper with that id");
    expect(said[1]).toContain("There is no tool called that");
    expect(said[2]).toContain("Give one to five short queries");
    expect(picks.map((p) => p.demo)).toEqual(["gpcr_rational_design"]);
  });

  it("stops when it goes round in circles or answers without using a tool", async () => {
    const same = await run(filler(30), { search: Array(10).fill([search("soil")]) });
    expect(same.asked.filter((a) => a.job === "search")).toHaveLength(4);
    const silent = await run(filler(30), { search: Array(10).fill([]) });
    expect(silent.asked.filter((a) => a.job === "search")).toHaveLength(3);
  });

  it("opens at most four papers at a time and 24 in all", async () => {
    const all = Array.from({ length: 40 }, (_, i) => `P${i + 1}`);
    const { read, steps, told } = await run(filler(40), {
      search: Array.from({ length: 10 }, (_, i) => [open(...all.slice(i * 4, i * 4 + 6))]),
    });
    expect(told()[0]?.match(/P\d+: nothing that fits/g)).toHaveLength(4);
    expect(read).toBe(24);
    expect(steps.filter((s) => s.kind === "read")).toHaveLength(24);
  });

  it("shows the reader one paper and the checker one question, and nothing about the team", async () => {
    const { asked } = await run([paper(1, "We made an aptamer."), paper(2, "Soil.")], {
      read: { 1: { rna: "aptamer" } },
    });
    for (const a of asked.filter((x) => x.job !== "search")) {
      expect(a.tools).toEqual([]);
      expect(JSON.stringify(a).match(/Fixture paper/g)).toHaveLength(1);
      expect(JSON.stringify(a)).not.toContain("Fixture Bio");
    }
    expect(asked.filter((a) => a.job === "check")).toHaveLength(2);
  });

  it("skips a paper that can't be read, but gives up when none can", async () => {
    const papers = [paper(1, "We made an aptamer."), ...filler(3)];
    const script: Script = { read: { 1: { rna: "aptamer" } } };
    const failing = (fails: (said: string) => boolean): Model => {
      const { model } = fake(script);
      return async (ask) => {
        if (ask.job === "read" && fails(String(ask.turns[0]?.content))) throw new Error("Busy");
        return model(ask);
      };
    };
    const find = (model: Model) =>
      findDemos({ who: "Fixture Bio", library: openLibrary(papers), model });
    expect(await find(failing((said) => said.includes("Fixture paper -1")))).toMatchObject({
      read: 3,
      picks: [{ demo: "nucleic_acid_tx_ht_molecular_design" }],
    });
    await expect(find(failing(() => true))).rejects.toThrow("Busy");
  });

  it("stops as soon as it is told to, and keeps what it has", async () => {
    const until = async (stop: (s: Step) => boolean) => {
      const seen: Step[] = [];
      const outcome = await run(
        [paper(1, HIDDEN), ...filler(30)],
        {
          search: [[FIVE], [open("P1")], [open("P2")]],
          read: { 1: { gpcr: "ghrelin" } },
        },
        async (s) => {
          seen.push(s);
          return !stop(s);
        },
      );
      return { ...outcome, seen, turns: outcome.asked.filter((a) => a.job === "search").length };
    };
    const early = await until((s) => s.kind === "search");
    expect(early).toMatchObject({ picks: [], read: 0, turns: 0 });
    expect(early.seen).toHaveLength(1);
    const late = await until((s) => s.kind === "check");
    expect(late).toMatchObject({ picks: [{ words: "ghrelin" }], turns: 2 });
    expect(late.seen.at(-1)?.kind).toBe("check");
  });
});

describe("the agent's answers in the app", () => {
  it("reads the numbered answers in the ways a model writes them", () => {
    expect(
      readAnswers(
        [
          '1. YES: "GLP-1 receptor"',
          "2) **YES** — *nanobody binders*.",
          "3. NO",
          "4. Yes",
          "I think 5. YES: made up",
          "6: YES: “new molecules, by AI”",
        ].join("\n"),
      ),
    ).toEqual({
      gpcr: "GLP-1 receptor",
      antibody: "nanobody binders",
      design: "new molecules, by AI",
    });
    expect(readAnswers("I can't answer that.")).toEqual({});
  });

  it("copies the sentence as it is written, even when the model changed a word", () => {
    const [item] = openLibrary([
      paper(1, "First. We solved Cryo\u2013EM structures  of a (bound) Nanobody complex. Last."),
    ]).items;
    if (!item) throw new Error("No item");
    const words = (said: string) => claimsOf({ antibody: said }, item)[0]?.words;
    expect(words("cryo-em structures of a")).toBe("Cryo\u2013EM structures  of a");
    expect(words("the bound nanobody complex")).toBe("Nanobody complex");
    // A short name must not be found inside a longer word, and one shared word is not enough.
    expect(words("body")).toBeUndefined();
    expect(words("a complex of many other things in cells")).toBeUndefined();
  });

  it("drops a yes on one kind of drug when its words name only another", () => {
    const [item] = openLibrary([
      paper(
        1,
        "Reviews of antisense drugs. An antibody that carries a peptide on GPR3. A BiTE made from mRNA.",
      ),
    ]).items;
    if (!item) throw new Error("No item");
    const kept = (question: Question, words: string) =>
      claimsOf({ [question]: words }, item).length === 1;
    expect(kept("peptide", "antisense drugs")).toBe(false);
    expect(kept("rna", "antisense drugs")).toBe(true);
    expect(kept("peptide", "An antibody that carries a peptide")).toBe(true);
    expect(kept("antibody", "A BiTE made from mRNA")).toBe(true);
    // What binds a receptor says nothing against the receptor.
    expect(kept("gpcr", "a peptide on GPR3")).toBe(true);
  });

  it("picks among Mirror Physics' demos of one kind by the paper's own words", () => {
    const demo = (question: Question, content: string, also: Question[] = []) => {
      const [item] = openLibrary([paper(1, content)]).items;
      const answers = Object.fromEntries([question, ...also].map((q) => [q, "the target"]));
      const claims = item ? claimsOf(answers, item) : [];
      return claims.find((c) => c.question === question)?.demo.key;
    };
    expect(demo("gpcr", "We study the target.")).toBe("gpcr_rational_design");
    expect(demo("gpcr", "An allosteric site on the target.")).toBe("tshr");
    expect(demo("gpcr", "We simulated the target.")).toBe("glp1r");
    expect(demo("gpcr", "We study the target.", ["data"])).toBe("gpcr_patent_literature");
    expect(demo("antibody", "An epitope on the target.")).toBe(
      "antibody_nanobody_structure_prediction",
    );
    expect(demo("rna", "Aptamers for the target.")).toBe("nucleic_acid_tx_ht_molecular_design");
    // Every question leads to a demo that Mirror Physics really has.
    for (const question of KEYS)
      expect(demo(question, "We study the target."), question).toBeTruthy();
  });

  it("shows the picks in the agent's order, with its reason and its words marked", () => {
    const pick = (demo: string, question: string, count: number) => ({
      demo,
      question,
      title: "Fixture paper",
      url: `https://example.org/${demo}`,
      date: null,
      paper: true,
      quote: "We woke mice with an orexin agonist.",
      words: "orexin agonist",
      count,
    });
    const matches = matchesOf([
      pick("small_molecule_rational_design", "binding", 3),
      pick("gpcr_rational_design", "gpcr", 1),
      pick("a_demo_that_was_removed", "gpcr", 1),
      pick("tshr", "a question from an older version", 1),
    ]);
    expect(suggest(matches).map((m) => m.key)).toEqual([
      "small_molecule_rational_design",
      "gpcr_rational_design",
    ]);
    expect(matches.map((m) => why(m))).toEqual([
      "3 of their papers are about how small molecules bind.",
      "One of their papers is about GPCRs.",
    ]);
    const proof = matches[0]?.proof;
    if (!proof) throw new Error("No proof");
    expect(spot(proof, proof.quote)).toEqual({ at: 21, length: 14 });
    // Its words are not in the title, so nothing there is marked.
    expect(spot(proof, "A GPCR in mice")).toBeNull();
  });

  it("groups the steps by search and by paper, even when papers were read side by side", () => {
    const read = (n: number): Step => ({
      kind: "read",
      title: `Fixture paper ${n}`,
      url: `https://example.org/${n}`,
    });
    const check = (n: number, question: string, no: "other" | null): Step => ({
      kind: "check",
      question,
      url: `https://example.org/${n}`,
      words: "words",
      no,
    });
    expect(
      entriesOf([
        { kind: "search", query: "receptor", found: 4 },
        { kind: "search", query: "aptamer", found: 0 },
        read(1),
        read(2),
        check(1, "gpcr", null),
        check(2, "rna", "other"),
        check(1, "a question from an older version", null),
        { kind: "search", query: "docking", found: 1 },
      ]),
    ).toEqual([
      {
        kind: "search",
        queries: [
          { query: "receptor", found: 4 },
          { query: "aptamer", found: 0 },
        ],
      },
      {
        kind: "paper",
        title: "Fixture paper 1",
        url: "https://example.org/1",
        checks: [{ about: "GPCRs", words: "words", no: null }],
      },
      {
        kind: "paper",
        title: "Fixture paper 2",
        url: "https://example.org/2",
        checks: [{ about: "RNA or DNA drugs", words: "words", no: "other" }],
      },
      { kind: "search", queries: [{ query: "docking", found: 1 }] },
    ]);
  });
});
