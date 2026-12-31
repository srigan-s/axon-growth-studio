import { z } from "zod";
import { MAX_READ, type TeamPaper } from "../teams";
import { plain } from "../text";
import { TransientFetchError } from "./fetchBounded";
import type { HttpClient } from "./http";
import type { AdapterResult, RawContact, RawSource } from "./types";

const BASE = "https://api.openalex.org";
/** Computational drug discovery methods; protein structure and dynamics; protein degradation and inhibitors. */
export const TOPICS = ["T10211", "T10044", "T12534"] as const;
export const DISCOVERY_TOPIC = TOPICS[0];

const shortId = (id: string) => id.replace("https://openalex.org/", "");
const withKey = (url: string, key?: string) =>
  key ? `${url}&api_key=${encodeURIComponent(key)}` : url;

/** It answers 429 both when it is busy and when the day's free reads are used up. Only the wait it asks for tells them apart. */
export function whyUnread(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  if (!/\b429\b/.test(message)) return message.slice(0, 240);
  const wait = e instanceof TransientFetchError ? e.retryAfterMs : null;
  return wait !== null && wait < 10 * 60_000
    ? "OpenAlex is busy right now. Try again in a minute."
    : "OpenAlex's free daily limit has run out. Try again tomorrow.";
}

const Institution = z.object({
  id: z.string(),
  ror: z.string().nullish(),
  display_name: z.string(),
  display_name_alternatives: z.array(z.string()).nullish(),
  display_name_acronyms: z.array(z.string()).nullish(),
  type: z.string().nullish(),
  homepage_url: z.string().nullish(),
  works_count: z.number().nullish(),
  topics: z.array(z.object({ display_name: z.string(), count: z.number() })).nullish(),
  geo: z
    .object({
      city: z.string().nullish(),
      region: z.string().nullish(),
      country: z.string().nullish(),
      country_code: z.string().nullish(),
    })
    .nullish(),
});
const Work = z.object({
  id: z.string(),
  doi: z.string().nullish(),
  title: z.string().nullish(),
  publication_date: z.string().nullish(),
  abstract_inverted_index: z.record(z.string(), z.array(z.number())).nullish(),
  authorships: z
    .array(
      z.object({
        author_position: z.string().nullish(),
        is_corresponding: z.boolean().nullish(),
        author: z.object({ display_name: z.string().nullish() }).nullish(),
        institutions: z.array(z.object({ id: z.string().nullish() })).nullish(),
      }),
    )
    .nullish(),
});

export type InstitutionRecord = {
  openalexId: string;
  rorId: string | null;
  name: string;
  aliases: string[];
  registryType: string;
  website: string | null;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  worksCount: number | null;
  /** What its works are most often about. Only filled when a single record is looked up. */
  topics: { name: string; works: number }[];
};

const FIELDS =
  "id,ror,display_name,display_name_alternatives,display_name_acronyms,type,homepage_url,geo,works_count";

function toRecord(raw: unknown): InstitutionRecord | null {
  const parsed = Institution.safeParse(raw);
  if (!parsed.success) return null;
  const r = parsed.data;
  return {
    openalexId: shortId(r.id),
    rorId: r.ror ?? null,
    name: r.display_name,
    aliases: [...(r.display_name_alternatives ?? []), ...(r.display_name_acronyms ?? [])].slice(
      0,
      8,
    ),
    registryType: r.type ?? "unknown",
    website: r.homepage_url ?? null,
    city: r.geo?.city ?? null,
    country: r.geo?.country ?? null,
    countryCode: r.geo?.country_code ?? null,
    worksCount: r.works_count ?? null,
    topics: (r.topics ?? []).map((t) => ({ name: t.display_name, works: t.count })),
  };
}
// One malformed record must not discard the page.
const toRecords = (raw: unknown[]) => raw.flatMap((r) => toRecord(r) ?? []);
const Page = z.object({
  results: z.array(z.unknown()),
  meta: z.object({ count: z.number() }).optional(),
});

/** One page of institutions of a registered type that publish on computational drug discovery. */
export async function listInstitutions(
  http: HttpClient,
  options: {
    type: "company" | "education" | "facility" | "nonprofit" | "healthcare";
    page: number;
    perPage?: number;
    apiKey?: string | undefined;
  },
): Promise<{ records: InstitutionRecord[]; total: number }> {
  const url = `${BASE}/institutions?filter=type:${options.type},topics.id:${DISCOVERY_TOPIC}&sort=works_count:desc&per-page=${options.perPage ?? 50}&page=${options.page}&select=${FIELDS}`;
  const page = Page.parse(await http.json(withKey(url, options.apiKey)));
  return { records: toRecords(page.results), total: page.meta?.count ?? 0 };
}

/** Works since `fromDate` whose primary topic is computational drug discovery. */
export async function countTopicWorks(
  http: HttpClient,
  institutionId: string,
  fromDate: string,
  apiKey?: string,
): Promise<number> {
  const url = `${BASE}/works?filter=authorships.institutions.id:${institutionId},primary_topic.id:${DISCOVERY_TOPIC},from_publication_date:${fromDate}&per-page=1&select=id`;
  return Page.parse(await http.json(withKey(url, apiKey))).meta?.count ?? 0;
}

/** Human-readable page behind the topic count, used as its citation. */
export const topicWorksUrl = (institutionId: string, fromDate: string) =>
  `https://openalex.org/works?filter=authorships.institutions.id:${institutionId},primary_topic.id:${DISCOVERY_TOPIC},from_publication_date:${fromDate}`;

export async function getInstitutions(
  http: HttpClient,
  ids: string[],
  apiKey?: string,
): Promise<InstitutionRecord[]> {
  const out: InstitutionRecord[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const url = `${BASE}/institutions?filter=openalex:${ids.slice(i, i + 50).join("|")}&per-page=50&select=${FIELDS},topics`;
    out.push(...toRecords(Page.parse(await http.json(withKey(url, apiKey))).results));
  }
  return out;
}

export function abstractFromIndex(index: Record<string, number[]> | null | undefined): string {
  if (!index) return "";
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) for (const p of positions) words[p] = word;
  return words.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

export function parseWorks(raw: unknown[], institutionId: string): AdapterResult {
  const sources: RawSource[] = [];
  const contacts: RawContact[] = [];
  for (const item of raw) {
    const parsed = Work.safeParse(item);
    if (!parsed.success || !parsed.data.title) continue;
    const w = parsed.data;
    const authors = w.authorships ?? [];
    const ours = authors.filter((a) =>
      (a.institutions ?? []).some((i) => i.id && shortId(i.id) === institutionId),
    );
    if (!ours.length) continue;
    const leads = ours.filter(
      (a) => a.is_corresponding || a.author_position === "first" || a.author_position === "last",
    );
    const title = plain(w.title ?? "");
    const url = w.doi ?? w.id;
    sources.push({
      externalId: shortId(w.id),
      provider: "openalex",
      sourceType: "publication",
      title,
      content: plain(abstractFromIndex(w.abstract_inverted_index)),
      url,
      publishedAt: w.publication_date ?? null,
      attribution: leads.length ? "lead" : "contributing",
    });
    for (const a of leads) {
      // The listing endpoint truncates long author lists, so "last" is only trusted when flagged.
      if (!a.author?.display_name || !(a.is_corresponding || a.author_position === "last"))
        continue;
      contacts.push({
        name: a.author.display_name,
        role: a.is_corresponding ? "Corresponding author" : "Senior author",
        basis: "authorship",
        sourceUrl: url,
        sourceTitle: title,
        seenOn: w.publication_date ?? null,
      });
    }
  }
  return { sources, contacts, found: sources.length };
}

/** Recent relevant works affiliated with one institution. One list request. */
export async function getWorks(
  http: HttpClient,
  institutionId: string,
  options: { limit?: number; fromDate: string; apiKey?: string | undefined },
): Promise<AdapterResult> {
  const url = `${BASE}/works?filter=authorships.institutions.id:${institutionId},topics.id:${TOPICS.join("|")},from_publication_date:${options.fromDate}&sort=publication_date:desc&per-page=${options.limit ?? 50}&select=id,doi,title,publication_date,authorships,abstract_inverted_index`;
  const page = Page.parse(await http.json(withKey(url, options.apiKey)));
  const parsed = parseWorks(page.results, institutionId);
  return { ...parsed, found: page.meta?.count ?? parsed.found };
}

const TeamWork = Work.extend({
  authorships: z
    .array(
      z.object({
        author: z
          .object({ id: z.string().nullish(), display_name: z.string().nullish() })
          .nullish(),
        institutions: z
          .array(z.object({ id: z.string().nullish(), lineage: z.array(z.string()).nullish() }))
          .nullish(),
      }),
    )
    .nullish(),
});
/** One reply with every paper can pass the size limit, so they are read in pages. */
const TEAM_PAGE = 100;

/** The newest papers from an organization and its labs, each with only the authors who work there. */
export async function getTeamPapers(
  http: HttpClient,
  institutionId: string,
  dates: { from: string; to: string },
  apiKey?: string,
): Promise<{ papers: TeamPaper[]; total: number }> {
  const papers = new Map<string, TeamPaper>();
  let total = 0;
  for (let page = 1; page <= MAX_READ / TEAM_PAGE; page++) {
    const url = `${BASE}/works?filter=authorships.institutions.lineage:${institutionId},topics.id:${TOPICS.join("|")},from_publication_date:${dates.from},to_publication_date:${dates.to}&sort=publication_date:desc&per-page=${TEAM_PAGE}&page=${page}&select=id,doi,title,publication_date,authorships,abstract_inverted_index`;
    const reply = Page.parse(await http.json(withKey(url, apiKey)));
    total = reply.meta?.count ?? reply.results.length;
    for (const item of reply.results) {
      const parsed = TeamWork.safeParse(item);
      if (!parsed.success || !parsed.data.title) continue;
      const w = parsed.data;
      const authors = new Map<string, string>();
      for (const { author, institutions } of w.authorships ?? []) {
        const ours = institutions?.some((i) =>
          [i.id, ...(i.lineage ?? [])].some((id) => id && shortId(id) === institutionId),
        );
        if (ours && author?.id && author.display_name)
          authors.set(shortId(author.id), author.display_name);
      }
      const title = plain(w.title ?? "");
      // A preprint and its journal version share a title. The newest one counts.
      const key = title.toLowerCase().replace(/[^a-z0-9]+/g, "") || w.id;
      if (!authors.size || papers.has(key)) continue;
      papers.set(key, {
        url: w.doi ?? w.id,
        date: w.publication_date ?? null,
        text: `${title}. ${plain(abstractFromIndex(w.abstract_inverted_index))}`,
        authors: [...authors].map(([id, name]) => ({ id, name })),
      });
    }
    if (total <= page * TEAM_PAGE) break;
  }
  return { papers: [...papers.values()], total };
}

/**
 * Receptor signaling gets its own list, so the others can't crowd GPCRs out. The rest are the topics
 * above, then antibodies, peptide synthesis, RNA interference, aptamers, nucleic acid chemistry and
 * machine learning on proteins.
 */
const DEMO_TOPICS = [
  "T11178",
  [...TOPICS, "T11016", "T10911", "T10725", "T10207", "T10432", "T12254"].join("|"),
];
const DEMO_PAGE = 200;
/** Up to this many papers all are read. Beyond it, only the newest of each list above. */
const DEMO_READ_ALL = 5 * DEMO_PAGE;

export type DemoPaper = { title: string; url: string; date: string | null; content: string };

/**
 * Papers from an organization and its labs, to pick demos from. They are listed and not searched for:
 * without a key, a search costs ten times as much of the daily limit and is often turned away.
 */
export async function getDemoPapers(
  http: HttpClient,
  institutionId: string,
  dates: { from: string; to: string },
  apiKey?: string,
): Promise<DemoPaper[]> {
  const papers = new Map<string, DemoPaper>();
  const list = async (page: number, topics?: string) => {
    const url = `${BASE}/works?filter=authorships.institutions.lineage:${institutionId}${topics ? `,topics.id:${topics}` : ""},from_publication_date:${dates.from},to_publication_date:${dates.to}&sort=publication_date:desc&per-page=${DEMO_PAGE}&page=${page}&select=id,doi,title,publication_date,abstract_inverted_index`;
    const reply = Page.parse(await http.json(withKey(url, apiKey)));
    for (const item of reply.results) {
      const w = Work.safeParse(item).data;
      if (!w?.title) continue;
      papers.set(w.id, {
        title: plain(w.title),
        url: w.doi ?? w.id,
        date: w.publication_date ?? null,
        content: plain(abstractFromIndex(w.abstract_inverted_index)),
      });
    }
    return reply.meta?.count ?? reply.results.length;
  };
  const total = await list(1);
  if (total > DEMO_READ_ALL) for (const topics of DEMO_TOPICS) await list(1, topics);
  else for (let page = 2; page <= Math.ceil(total / DEMO_PAGE); page++) await list(page);
  return [...papers.values()];
}
