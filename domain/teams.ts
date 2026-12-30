import { CAPABILITIES } from "./capabilities";
import { inSentence, WORKFLOWS } from "./taxonomy";

/** A paper, with only the authors who work at the organization we asked about. */
export interface TeamPaper {
  url: string;
  date: string | null;
  text: string;
  authors: { id: string; name: string }[];
}
export interface Team {
  people: number;
  papers: number;
  /** Papers that name work Axon is documented to cover. */
  matching: number;
  latest: string | null;
  /** The newest of the matching papers. */
  url: string;
  work: { key: string; papers: number }[];
  /** People here who have published with another team (its index), and the newest paper that shows it. */
  intros: Intro[];
}
export interface Intro {
  name: string;
  team: number;
  url: string;
}

/** The most papers read for one organization, newest first. */
export const MAX_READ = 200;
/** Papers with more authors than this are company-wide, and would join separate teams. */
const MAX_AUTHORS = 30;
const MIN_PEOPLE = 3;
const MIN_PAPERS = 2;

const documented = CAPABILITIES.filter((c) => c.verificationStatus === "documented");
const COVERED = new Set(documented.flatMap((c) => c.workflowKeys));
/** Everybody does these, so they name a team only when nothing else does. */
const GENERAL = new Set(["literature_mining", "workflow_automation"]);
const SHORT: Record<string, string> = {
  docking: "Docking",
  virtual_screening: "Virtual screening",
  pharmacophore: "Similarity search",
  conformers: "Conformers",
  molecular_dynamics: "Molecular dynamics",
  admet: "ADMET",
  qsar: "Property models",
  structure_prediction: "Structure prediction",
  structural_biology: "Protein structures",
  generative_design: "Molecule design",
  quantum_chemistry: "Quantum chemistry",
  literature_mining: "Literature search",
  workflow_automation: "Workflow automation",
};

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sum = (xs: Iterable<number>) => {
  let total = 0;
  for (const x of xs) total += x;
  return total;
};

type Links = Map<string, Map<string, number>>;
const link = (links: Links, a: string, b: string, weight: number) => {
  const row = links.get(a) ?? new Map<string, number>();
  links.set(a, row.set(b, (row.get(b) ?? 0) + weight));
};

/**
 * Louvain grouping: people who publish together more than chance would suggest end up together.
 * It walks everything in a fixed order, so the same papers always give the same teams.
 */
function group(people: string[], links: Links): Map<string, string> {
  const team = new Map(people.map((p) => [p, p]));
  let graph = links;
  let nodes = [...people].sort();
  for (let level = 0; level < 10; level++) {
    const degree = new Map(
      nodes.map((n) => [n, sum([...(graph.get(n) ?? [])].map(([m, w]) => (m === n ? 2 * w : w)))]),
    );
    const total = sum(degree.values());
    if (!total) break;
    const at = new Map(nodes.map((n) => [n, n]));
    const size = new Map(degree);
    let changed = false;
    for (let pass = 0, moved = true; moved && pass < 50; pass++) {
      moved = false;
      for (const n of nodes) {
        const from = at.get(n) ?? n;
        const own = degree.get(n) ?? 0;
        const near = new Map<string, number>();
        for (const [m, w] of graph.get(n) ?? []) {
          const t = at.get(m) ?? m;
          if (m !== n) near.set(t, (near.get(t) ?? 0) + w);
        }
        size.set(from, (size.get(from) ?? 0) - own);
        const gain = (t: string) => (near.get(t) ?? 0) - ((size.get(t) ?? 0) * own) / total;
        let best = from;
        for (const t of [...near.keys()].sort()) if (gain(t) > gain(best) + 1e-9) best = t;
        size.set(best, (size.get(best) ?? 0) + own);
        if (best === from) continue;
        at.set(n, best);
        moved = true;
        changed = true;
      }
    }
    if (!changed) break;
    for (const [p, t] of team) team.set(p, at.get(t) ?? t);
    const next: Links = new Map();
    for (const [a, row] of graph)
      for (const [b, w] of row) {
        if (a > b) continue;
        const x = at.get(a) ?? a;
        const y = at.get(b) ?? b;
        link(next, x, y, w);
        if (x !== y) link(next, y, x, w);
      }
    graph = next;
    nodes = [...new Set(at.values())].sort();
  }
  return team;
}

/** Best match first, so the first team is the suggested place to start. */
export function mapTeams(papers: TeamPaper[]): { teams: Team[]; others: number } {
  const used = papers
    .filter((p) => p.authors.length && p.authors.length <= MAX_AUTHORS)
    .sort((a, b) => order(b.date ?? "", a.date ?? "") || order(a.url, b.url));
  const names = new Map<string, string>();
  const links: Links = new Map();
  for (const { authors } of used)
    for (const a of authors) {
      if (!names.has(a.id)) names.set(a.id, a.name);
      for (const b of authors) if (a.id !== b.id) link(links, a.id, b.id, 1 / (authors.length - 1));
    }
  const teamOf = group([...names.keys()], links);
  const people = new Map<string, number>();
  for (const t of teamOf.values()) people.set(t, (people.get(t) ?? 0) + 1);

  // A paper belongs to the team most of its authors are in.
  const papersOf = new Map<string, TeamPaper[]>();
  for (const p of used) {
    const votes = new Map<string, number>();
    for (const a of p.authors) {
      const t = teamOf.get(a.id) ?? a.id;
      votes.set(t, (votes.get(t) ?? 0) + 1);
    }
    const home = [...votes].sort((a, b) => b[1] - a[1] || order(a[0], b[0]))[0]?.[0] ?? "";
    papersOf.set(home, [...(papersOf.get(home) ?? []), p]);
  }

  const found = [...papersOf]
    .filter(([key, own]) => (people.get(key) ?? 0) >= MIN_PEOPLE && own.length >= MIN_PAPERS)
    .map(([key, own]) => {
      const work = new Map<string, number>();
      const matching = own.filter((p) => {
        const keys = WORKFLOWS.filter((w) => COVERED.has(w.key) && w.re.test(p.text));
        for (const w of keys) work.set(w.key, (work.get(w.key) ?? 0) + 1);
        return keys.length > 0;
      });
      return { key, own, matching, work };
    });
  const kept = found
    .flatMap((t) => (t.matching[0] ? [{ ...t, url: t.matching[0].url }] : []))
    .sort(
      (a, b) =>
        b.matching.length - a.matching.length || b.own.length - a.own.length || order(a.key, b.key),
    );

  const place = new Map(kept.map((t, i) => [t.key, i]));
  const placeOf = (id: string) => place.get(teamOf.get(id) ?? "");
  const intros = kept.map(() => new Map<string, Intro>());
  for (const p of used) {
    const here = new Set(p.authors.map((a) => placeOf(a.id)));
    for (const a of p.authors) {
      const own = placeOf(a.id);
      const known = own === undefined ? undefined : intros[own];
      for (const team of here) {
        const key = `${a.id} ${team}`;
        if (known && team !== undefined && team !== own && !known.has(key))
          known.set(key, { name: names.get(a.id) ?? a.name, team, url: p.url });
      }
    }
  }

  return {
    teams: kept.map((t, i) => ({
      people: people.get(t.key) ?? 0,
      papers: t.own.length,
      matching: t.matching.length,
      latest: t.own[0]?.date ?? null,
      url: t.url,
      work: [...t.work]
        .map(([key, papers]) => ({ key, papers }))
        .sort(
          (a, b) =>
            Number(GENERAL.has(a.key)) - Number(GENERAL.has(b.key)) ||
            b.papers - a.papers ||
            order(a.key, b.key),
        ),
      intros: [...(intros[i]?.values() ?? [])],
    })),
    others: found.length - kept.length,
  };
}

/** Teams the first one has published with, best match first. */
export function nextTeams(
  teams: Team[],
  first: number,
): { team: Team; at: number; intros: Intro[] }[] {
  const known = teams[first]?.intros ?? [];
  return teams
    .map((team, at) => ({ team, at, intros: known.filter((i) => i.team === at) }))
    .filter((t) => t.intros.length)
    .sort(
      (a, b) =>
        b.team.matching - a.team.matching ||
        b.intros.length - a.intros.length ||
        order(b.team.latest ?? "", a.team.latest ?? "") ||
        a.at - b.at,
    );
}

export const workName = (key: string) => SHORT[key] ?? key;

/** Named after the work their papers mention most, because a public paper doesn't name the team. */
export function teamNames(teams: Pick<Team, "work">[]): string[] {
  const names = teams.map(({ work }) =>
    work
      .filter((w, i) => !i || !GENERAL.has(w.key))
      .slice(0, 2)
      .map((w, i) => (i ? inSentence(workName(w.key)) : workName(w.key)))
      .join(" and "),
  );
  return names.map((name, i) => {
    const same = names.filter((n) => n === name).length;
    return same > 1
      ? `${name}, team ${names.slice(0, i + 1).filter((n) => n === name).length}`
      : name;
  });
}

/** What Mirror Physics documents for this work. */
export const axonFor = (key: string) => documented.find((c) => c.workflowKeys.includes(key));
