import { describe, expect, it } from "vitest";
import { createHttp } from "../domain/sources/http";
import { getTeamPapers } from "../domain/sources/openalex";
import { mapTeams, nextTeams, type TeamPaper, teamNames } from "../domain/teams";

// Every person, paper and id below is invented.

const DOCKING = "We ran molecular docking.";
const DYNAMICS = "We ran molecular dynamics.";
const someone = (id: string) => ({ id, name: `Fixture ${id}` });
const paper = (day: number, ids: string, text = DOCKING): TeamPaper => ({
  url: `https://example.org/${day}`,
  date: `2026-01-${String(day).padStart(2, "0")}`,
  text,
  authors: ids.split(" ").map(someone),
});
/** Teams A, B and C. Only A1 has published with another team, twice. */
const PAPERS = [
  paper(20, "A1 A2 A3 A4"),
  paper(19, "A1 A2 A3"),
  paper(18, "A2 A3 A4"),
  paper(17, "B1 B2 B3", DYNAMICS),
  paper(16, "B1 B2 B3 B4", DYNAMICS),
  paper(12, "A1 B1 B2 B3", "A study with no named method."),
  paper(11, "A1 B1 B2 B3", DYNAMICS),
  paper(10, "C1 C2 C3", "A study with no named method."),
  paper(9, "C1 C2 C3", "A study with no named method."),
];

describe("working out teams from papers", () => {
  it("puts people who publish together in one team, whatever order the papers come in", () => {
    const { teams } = mapTeams(PAPERS);
    expect(teams.map((t) => [t.work[0]?.key, t.people, t.papers, t.matching])).toEqual([
      ["molecular_dynamics", 4, 4, 3],
      ["docking", 4, 3, 3],
    ]);
    expect(mapTeams([...PAPERS].reverse()).teams).toEqual(teams);
  });

  it("names who could introduce you, with the newest paper that shows it", () => {
    const { teams } = mapTeams(PAPERS);
    expect(nextTeams(teams, 1)).toEqual([
      {
        team: teams[0],
        at: 0,
        intros: [{ name: "Fixture A1", team: 0, url: "https://example.org/12" }],
      },
    ]);
  });

  it("counts teams whose papers name no work Axon covers, but doesn't suggest them", () => {
    const { teams, others } = mapTeams(PAPERS);
    expect(teams).toHaveLength(2);
    expect(others).toBe(1);
  });

  it("ignores company-wide papers, which would join separate teams", () => {
    const everyone = Array.from({ length: 24 }, (_, i) => `D${i}`);
    const all = paper(25, ["A1", "A2", "A3", "A4", "B1", "B2", "B3", ...everyone].join(" "));
    expect(all.authors).toHaveLength(31);
    expect(mapTeams([...PAPERS, all])).toEqual(mapTeams(PAPERS));
  });

  it("numbers teams that would share a name", () => {
    const work = (...keys: string[]) => ({ work: keys.map((key) => ({ key, papers: 1 })) });
    expect(
      teamNames([work("docking", "admet"), work("docking"), work("docking", "admet")]),
    ).toEqual(["Docking and ADMET, team 1", "Docking", "Docking and ADMET, team 2"]);
  });
});

describe("reading an organization's papers", () => {
  const at = (id: string, ...parents: string[]) => ({
    id: `https://openalex.org/${id}`,
    lineage: [id, ...parents].map((i) => `https://openalex.org/${i}`),
  });
  const author = (id: string, ...institutions: object[]) => ({
    author: { id: `https://openalex.org/${id}`, display_name: `Fixture ${id}` },
    institutions,
  });
  const work = (n: number, o: object = {}) => ({
    id: `https://openalex.org/W${n}`,
    doi: null,
    title: `Fixture paper ${n}`,
    publication_date: "2026-01-02",
    abstract_inverted_index: { Docking: [1], "<b>Fast</b>": [0] },
    authorships: [author("A1", at("I1"))],
    ...o,
  });
  const read = async (pages: { count: number; results: unknown[] }[]) => {
    const urls: string[] = [];
    const fetchImpl = (async (u: unknown) => {
      const { count, results } = pages[urls.push(String(u)) - 1] ?? { count: 0, results: [] };
      return new Response(JSON.stringify({ meta: { count }, results }));
    }) as unknown as typeof fetch;
    const http = createHttp({ fetchImpl, sleep: async () => {} });
    return { ...(await getTeamPapers(http, "I1", { from: "2023-01-02", to: "2026-01-02" })), urls };
  };

  it("keeps the authors of the organization and its labs, and nobody else", async () => {
    const authorships = [
      author("A1", at("I1")),
      author("A2", at("I9", "I1")),
      author("A3", at("I2")),
      { author: { id: null, display_name: "Fixture without an id" }, institutions: [at("I1")] },
    ];
    const { papers } = await read([{ count: 1, results: [work(1, { authorships })] }]);
    expect(papers).toEqual([
      {
        url: "https://openalex.org/W1",
        date: "2026-01-02",
        text: "Fixture paper 1. Fast Docking",
        authors: [
          { id: "A1", name: "Fixture A1" },
          { id: "A2", name: "Fixture A2" },
        ],
      },
    ]);
  });

  it("skips a broken record and counts a preprint and its journal version once", async () => {
    const results = [{ id: 7 }, work(1), work(2, { title: "FIXTURE paper: 1" }), work(3)];
    const { papers, total } = await read([{ count: 4, results }]);
    expect(papers.map((p) => p.url)).toEqual([
      "https://openalex.org/W1",
      "https://openalex.org/W3",
    ]);
    expect(total).toBe(4);
  });

  it("reads at most two pages, and the second only when there is one", async () => {
    const page = (n: number, count: number) => ({ count, results: [work(n)] });
    expect((await read([page(1, 100), page(2, 100)])).urls).toHaveLength(1);
    const long = await read([page(1, 900), page(2, 900), page(3, 900)]);
    expect(long.urls).toHaveLength(2);
    expect(long.papers).toHaveLength(2);
    expect(long.total).toBe(900);
  });
});
