import { CAPABILITIES } from "./capabilities";
import { type Identity, resolve } from "./entity";
import { extractClaims } from "./extraction";
import { buildProfile, type Profile, toDoc } from "./profile";
import { combine, DEFAULT_WEIGHTS, DIMENSIONS } from "./scoring";
import type { RawSource } from "./sources/types";

export type Labels = {
  labelledOn: string;
  labeller: string;
  method: string;
  sources: { organization: string; provider: string; externalId: string; workflows: string[] }[];
  entityPairs: {
    a: LabelIdentity;
    b: LabelIdentity;
    expected: "join" | "ask" | "separate";
    why: string;
  }[];
};
type LabelIdentity = Pick<Identity, "name" | "country" | "domain" | "rorId">;
export type EvalOrg = {
  name: string;
  disposition: string;
  topicWorks: number | null;
  sources: RawSource[];
};

const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : null);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

type Counts = { hit: number; extra: number; missed: number };
const compare = (expected: Set<string>, got: Set<string>, c: Counts) => {
  for (const k of got) expected.has(k) ? c.hit++ : c.extra++;
  for (const k of expected) if (!got.has(k)) c.missed++;
};
const rates = (c: Counts) => ({
  ...c,
  precision: pct(c.hit, c.hit + c.extra),
  recall: pct(c.hit, c.hit + c.missed),
});

/** Spearman correlation of two orderings of the same items, without ties. */
function rankCorrelation(a: string[], b: string[]): number {
  const at = new Map(b.map((id, i) => [id, i]));
  const d2 = a.reduce((n, id, i) => n + (i - (at.get(id) ?? 0)) ** 2, 0);
  return 1 - (6 * d2) / (a.length * (a.length ** 2 - 1));
}

const ACTION = { same: "join", review: "ask", distinct: "separate" } as const;

/** Every number on the evaluation page. Pure, so the stored results can be recomputed in a test. */
export async function evaluate(orgs: EvalOrg[], labels: Labels, asOf: string) {
  const build = (o: EvalOrg, sources: RawSource[]) =>
    buildProfile({
      name: o.name,
      topicWorks: o.topicWorks,
      topicWorksUrl: null,
      sources,
      capabilities: CAPABILITIES,
      asOf,
    });
  const built: { org: EvalOrg; profile: Profile }[] = [];
  let sameWhenReordered = 0;
  let eligible = 0;
  let rejected = 0;
  let cited = 0;
  const squash = (s: string) => s.replace(/\s+/g, " ").trim();
  for (const org of orgs) {
    const profile = await build(org, org.sources);
    const again = await build(org, [...org.sources].reverse());
    if (
      again.inputHash === profile.inputHash &&
      JSON.stringify(again.fit) === JSON.stringify(profile.fit)
    )
      sameWhenReordered++;
    const docs = new Map(org.sources.map((s) => [toDoc(s).id, s]));
    for (const c of profile.claims) {
      if (c.verdict.status !== "eligible") {
        rejected++;
        continue;
      }
      eligible++;
      const s = docs.get(c.sourceId);
      if (
        s?.url.startsWith("https://") &&
        squash(`${s.title} ${s.content}`).includes(squash(c.excerpt))
      )
        cited++;
    }
    built.push({ org, profile });
  }

  const workflow: Counts = { hit: 0, extra: 0, missed: 0 };
  const capability: Counts = { hit: 0, extra: 0, missed: 0 };
  const errors: { source: string; organization: string; extra: string[]; missed: string[] }[] = [];
  const perOrg: { organization: string; records: number; agreed: number }[] = [];
  const capsFor = (keys: Set<string>) =>
    new Set(
      CAPABILITIES.filter(
        (c) => c.verificationStatus !== "not_documented" && c.workflowKeys.some((k) => keys.has(k)),
      ).map((c) => c.key),
    );
  for (const name of [...new Set(labels.sources.map((s) => s.organization))]) {
    const org = orgs.find((o) => o.name === name);
    const rows = labels.sources.filter((s) => s.organization === name);
    const expectedAll = new Set<string>();
    const gotAll = new Set<string>();
    let agreed = 0;
    for (const row of rows) {
      const source = org?.sources.find(
        (s) => s.externalId === row.externalId && s.provider === row.provider,
      );
      if (!source) throw new Error(`Labelled record ${row.externalId} is not in the snapshot`);
      const got = new Set(
        extractClaims(toDoc(source), name)
          .filter((c) => c.claimType === "workflow")
          .map((c) => c.claimKey),
      );
      const expected = new Set(row.workflows);
      compare(expected, got, workflow);
      for (const k of expected) expectedAll.add(k);
      for (const k of got) gotAll.add(k);
      const extra = [...got].filter((k) => !expected.has(k));
      const missed = [...expected].filter((k) => !got.has(k));
      if (extra.length || missed.length)
        errors.push({ source: source.title, organization: name, extra, missed });
      else agreed++;
    }
    compare(capsFor(expectedAll), capsFor(gotAll), capability);
    perOrg.push({ organization: name, records: rows.length, agreed });
  }

  const pairs = labels.entityPairs.map((p) => {
    const id = (x: LabelIdentity): Identity => ({ ...x, aliases: [], openalexId: null });
    return {
      a: p.a.name,
      b: p.b.name,
      expected: p.expected,
      got: ACTION[resolve(id(p.a), id(p.b)).action],
      why: p.why,
    };
  });

  const order = (weights: typeof DEFAULT_WEIGHTS) =>
    built
      .map(({ org, profile }) => ({
        name: org.name,
        score: combine(profile.dimensions, weights, org.disposition).rankingScore ?? -1,
      }))
      .sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : 1))
      .map((x) => x.name);
  const base = order(DEFAULT_WEIGHTS);
  const top = new Set(base.slice(0, 10));
  const shifts = DIMENSIONS.flatMap((d) =>
    [0.8, 1.2].map((f) => {
      const next = order({ ...DEFAULT_WEIGHTS, [d]: DEFAULT_WEIGHTS[d] * f });
      return {
        dimension: d,
        factor: f,
        correlation: r3(rankCorrelation(base, next)),
        top10Kept: next.slice(0, 10).filter((n) => top.has(n)).length,
      };
    }),
  );

  return {
    asOf,
    organizations: orgs.length,
    citations: { claims: eligible, traced: cited, rejected, rate: pct(cited, eligible) },
    workflows: { records: labels.sources.length, ...rates(workflow), errors, perOrg },
    capabilities: rates(capability),
    entities: {
      pairs: pairs.length,
      correct: pairs.filter((p) => p.expected === p.got).length,
      wrongMerges: pairs.filter((p) => p.got === "join" && p.expected !== "join").length,
      disagreements: pairs.filter((p) => p.expected !== p.got),
    },
    consistency: { checked: orgs.length, identical: sameWhenReordered },
    ranking: {
      scenarios: shifts.length,
      lowestCorrelation: Math.min(...shifts.map((s) => s.correlation)),
      fewestTop10Kept: Math.min(...shifts.map((s) => s.top10Kept)),
    },
    completeness: {
      averageCoverage:
        Math.round((10 * built.reduce((n, b) => n + b.profile.fit.coverage, 0)) / orgs.length) / 10,
      known: DIMENSIONS.map((d) => ({
        dimension: d,
        organizations: built.filter(
          (b) => b.profile.dimensions.find((x) => x.dimension === d)?.score != null,
        ).length,
      })),
    },
  };
}
export type Evaluation = Awaited<ReturnType<typeof evaluate>>;
