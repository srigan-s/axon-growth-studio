/**
 * Builds data/snapshot.json from public registries. Run: npx bun scripts/snapshot.ts
 * Responses are cached in .cache/snapshot so a rerun costs no API budget. Contact names are discarded.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CAPABILITIES } from "../domain/capabilities";
import { domainOf } from "../domain/entity";
import { extractClaims } from "../domain/extraction";
import { sha256Hex } from "../domain/hash";
import { buildProfile, dedupeSources, toDoc } from "../domain/profile";
import { createHttp } from "../domain/sources/http";
import {
  countTopicWorks,
  getInstitutions,
  getWorks,
  type InstitutionRecord,
} from "../domain/sources/openalex";
import { getEuropePmc, getNihGrants, getTrials } from "../domain/sources/registries";
import type { AdapterResult, RawSource } from "../domain/sources/types";
import {
  COMPETITOR_REASON,
  COMPETITORS,
  DISPLAY_NAMES,
  EXISTING,
  EXISTING_REASON,
  NO_REGISTRY,
  OUT_OF_SCOPE,
  OUT_OF_SCOPE_REASON,
  PROSPECTS,
} from "./curation";

const FROM = "2021-01-01";
const TODAY = new Date().toISOString().slice(0, 10);
const CACHE = ".cache/snapshot";
const log = (s: string) => process.stdout.write(`${s}\n`);
mkdirSync(CACHE, { recursive: true });
mkdirSync("data", { recursive: true });

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const file = `${CACHE}/${key.replace(/[^\w-]/g, "_")}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const value = await load();
  writeFileSync(file, JSON.stringify(value));
  return value;
}

const http = createHttp();
const errors: string[] = [];
const EMPTY: AdapterResult = { sources: [], contacts: [], found: 0 };

/** Results are cached without contact names, so none ever reach disk. */
async function attempt(key: string, load: () => Promise<AdapterResult>): Promise<AdapterResult> {
  try {
    return await cached(key, async () => ({ ...(await load()), contacts: [] }));
  } catch (e) {
    errors.push(`${key}: ${e instanceof Error ? e.message : e}`);
    return EMPTY;
  }
}

/** Keeps only the sentences claims quote, so the file stays small and re-extraction gives the same claims. */
async function condense(s: RawSource, name: string) {
  const excerpts = [...new Set(extractClaims(toDoc(s), name).map((c) => c.excerpt))];
  return {
    ...s,
    content: excerpts.filter((x) => !s.title.includes(x)).join("\n"),
    contentHash: await sha256Hex(`${s.title}\n${s.content}`),
    excerpted: true,
  };
}

function pick(sources: RawSource[], name: string): RawSource[] {
  return sources
    .map((s) => {
      const claims = extractClaims(toDoc(s), name);
      const n = (t: string) => claims.filter((c) => c.claimType === t).length;
      const value =
        2 * n("workflow") + n("tool") + n("bottleneck") + (s.attribution === "lead" ? 3 : 0);
      return { s, workflows: n("workflow"), value };
    })
    .filter((x) => x.workflows > 0)
    .sort((a, b) => b.value - a.value || (a.s.externalId < b.s.externalId ? -1 : 1))
    .slice(0, 12)
    .map((x) => x.s);
}

async function assemble<T extends { name: string }>(org: T, raw: RawSource[]) {
  const { unique } = dedupeSources(raw);
  const of = (t: string) => unique.filter((s) => s.sourceType === t);
  const chosen = [
    ...pick(of("publication"), org.name),
    ...of("grant").slice(0, 4),
    ...of("trial")
      .filter((t) => t.active)
      .slice(0, 6),
  ];
  return { ...org, sources: await Promise.all(chosen.map((s) => condense(s, org.name))) };
}

const flatten = (groups: Record<string, string[]>, disposition: string, reason: string | null) =>
  Object.entries(groups).flatMap(([type, list]) =>
    list.map((id) => ({ id, type, disposition, reason })),
  );
const all = [
  ...flatten(PROSPECTS, "prospect", null),
  ...flatten(EXISTING, "existing_association", EXISTING_REASON),
  ...flatten(COMPETITORS, "potential_competitor", COMPETITOR_REASON),
  ...flatten(OUT_OF_SCOPE, "out_of_scope", OUT_OF_SCOPE_REASON),
];
if (new Set(all.map((a) => a.id)).size !== all.length) throw new Error("Duplicate curated ID");

const records = await cached("institutions", () =>
  getInstitutions(
    http,
    all.map((a) => a.id),
  ),
);
const byId = new Map<string, InstitutionRecord>(records.map((r) => [r.openalexId, r]));
const missing = all.filter((a) => !byId.has(a.id)).map((a) => a.id);
if (missing.length) log(`Not found in OpenAlex: ${missing.join(", ")}`);

const bare = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, "");
const counts = new Map<string, number>();
for (const r of records) counts.set(bare(r.name), (counts.get(bare(r.name)) ?? 0) + 1);

const organizations = [];
for (const c of all) {
  const r = byId.get(c.id);
  if (!r) continue;
  // Regional records of one company keep their country so they stay tellable apart.
  const name = DISPLAY_NAMES[c.id] ?? ((counts.get(bare(r.name)) ?? 0) > 1 ? r.name : bare(r.name));
  const works = await attempt(`works-${c.id}`, () =>
    getWorks(http, c.id, { fromDate: FROM, limit: 50 }),
  );
  const topicWorks: number | null = await cached(`count-${c.id}`, () =>
    countTopicWorks(http, c.id, FROM),
  );
  const grants = await attempt(`nih-${c.id}`, () => getNihGrants(http, bare(r.name), TODAY));
  const trials =
    c.type === "academic" || c.disposition === "out_of_scope"
      ? EMPTY
      : await attempt(`trials-${c.id}`, () => getTrials(http, bare(r.name)));
  const org = {
    name,
    aliases: [...new Set([r.name, ...r.aliases])].filter((a) => a !== name).slice(0, 6),
    orgType: c.type,
    disposition: c.disposition,
    dispositionReason: c.reason,
    website: r.website?.replace(/^http:/, "https:") ?? null,
    domain: domainOf(r.website),
    openalexId: r.openalexId as string | null,
    rorId: r.rorId,
    city: r.city,
    country: r.country,
    worksCount: r.worksCount,
    topicWorks,
  };
  const done = await assemble(org, [...works.sources, ...grants.sources, ...trials.sources]);
  organizations.push(done);
  log(`${organizations.length} ${name}: ${done.sources.length} sources`);
}
for (const m of NO_REGISTRY) {
  const works = await attempt(`epmc-${m.name}`, () => getEuropePmc(http, m.name));
  const grants = await attempt(`nih-${m.name}`, () => getNihGrants(http, m.name, TODAY));
  const trials = await attempt(`trials-${m.name}`, () => getTrials(http, m.name));
  const org = {
    name: m.name,
    aliases: [] as string[],
    orgType: m.type,
    disposition: m.outOfScope ? "out_of_scope" : "prospect",
    dispositionReason: m.outOfScope ?? null,
    website: `https://${m.domain}`,
    domain: m.domain,
    openalexId: null,
    rorId: null,
    city: null,
    country: null,
    worksCount: null,
    topicWorks: null,
  };
  const done = await assemble(org, [...works.sources, ...grants.sources, ...trials.sources]);
  organizations.push(done);
  log(`${organizations.length} ${m.name}: ${done.sources.length} sources (hits ${works.found})`);
}

const kept = [];
const dropped: string[] = [];
for (const o of organizations) {
  if (!o.sources.some((s) => s.sourceType !== "trial")) {
    dropped.push(o.name);
    continue;
  }
  // The condensed text must still pass every check, or the snapshot would show unverifiable quotes.
  const p = await buildProfile({
    name: o.name,
    topicWorks: o.topicWorks,
    topicWorksUrl: null,
    sources: o.sources,
    capabilities: CAPABILITIES,
    asOf: TODAY,
  });
  const lost = p.claims.filter((c) => c.verdict.reason === "excerpt_present");
  if (lost.length) throw new Error(`${o.name}: ${lost.length} quotes lost, first ${lost[0]?.ref}`);
  kept.push(o);
}
const snapshot = {
  builtOn: TODAY,
  worksFrom: FROM,
  note: "Public records from OpenAlex, Europe PMC, NIH RePORTER and ClinicalTrials.gov. Text is limited to the sentences the app quotes. No contact names.",
  organizations: kept,
};
writeFileSync("data/snapshot.json", `${JSON.stringify(snapshot)}\n`);
log(`Kept ${kept.length}. Dropped without usable evidence: ${dropped.join(", ") || "none"}`);
log(`Sources ${kept.reduce((n, o) => n + o.sources.length, 0)}. ${JSON.stringify(http.stats)}`);
log(`Errors: ${errors.length}\n${errors.join("\n")}`);
