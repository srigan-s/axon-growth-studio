import type { PublicSource } from "./examples";
import { looksInjected } from "./verification";

/** What one organization has published, held in memory so an agent can search it as often as it likes. */
export interface Library {
  items: Item[];
  /** Left out because their text is written to steer an AI. */
  blocked: number;
  get: (id: string) => Item | undefined;
  search: (query: string, limit?: number) => Results;
}
export interface Item extends PublicSource {
  /** Short, because a small model copies a long link wrong. */
  id: string;
}
export interface Results {
  /** How many have every word of the query. */
  full: number;
  hits: { item: Item; line: string }[];
}

const COMMON = new Set(
  "a an and are as at be been by for from has have in into is it its of on or our that the their these this those to was we were which with".split(
    " ",
  ),
);
const wordsIn = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9α-ω]+/)
    .filter(Boolean);
const stem = (word: string) =>
  word.length > 3 ? word.replace(/ies$/, "y").replace(/(?<![su])s$/, "") : word;
/** The words that count in a search, with plurals folded. */
export const terms = (text: string) =>
  wordsIn(text)
    .filter((w) => !COMMON.has(w))
    .map(stem);

/** Spacing, case and the kind of dash or quote mark don't count as a difference. */
export const plainly = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

/** The title comes first, then the sentences of the text. */
export const sentencesOf = ({ title, content }: Pick<PublicSource, "title" | "content">) => [
  title,
  ...content
    .split(/(?<=[.!?])\s+(?=[A-Z0-9(])|\n+/)
    .map((s) => s.trim())
    .filter(Boolean),
];

/** How much a word in a title counts, against one in the text. */
const IN_TITLE = 3;
/** The usual settings for BM25, a standard way to rank search results. */
const K = 1.2;
const B = 0.75;

export function openLibrary(sources: PublicSource[]): Library {
  const seen = new Set<string>();
  const safe = sources.filter((s) => !looksInjected(`${s.title}\n${s.content}`));
  const items = [...safe]
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.url.localeCompare(b.url))
    // The same paper can come from two places, and a preprint can share its title. The newest one counts.
    .filter((s) => {
      const title = s.title.toLowerCase().replace(/[^a-z0-9]+/g, "") || s.url;
      if (seen.has(title) || seen.has(s.url)) return false;
      seen.add(title).add(s.url);
      return true;
    })
    .map((s, i): Item => ({ ...s, id: `P${i + 1}` }));

  const index = items.map((item) => {
    const of = new Map<string, number>();
    const title = terms(item.title);
    const text = terms(item.content);
    for (const t of title) of.set(t, (of.get(t) ?? 0) + IN_TITLE);
    for (const t of text) of.set(t, (of.get(t) ?? 0) + 1);
    return { of, length: title.length * IN_TITLE + text.length };
  });
  const usual = index.reduce((n, d) => n + d.length, 0) / (index.length || 1) || 1;
  const inHowMany = new Map<string, number>();
  for (const { of } of index)
    for (const t of of.keys()) inHowMany.set(t, (inHowMany.get(t) ?? 0) + 1);
  const rarity = (t: string) => {
    const n = inHowMany.get(t) ?? 0;
    return Math.log(1 + (items.length - n + 0.5) / (n + 0.5));
  };

  return {
    items,
    blocked: sources.length - safe.length,
    get: (id) => items.find((i) => i.id === id.trim().toUpperCase()),
    search(query, limit = 8) {
      const wanted = [...new Set(terms(query))];
      let full = 0;
      const scored = index.flatMap(({ of, length }, i) => {
        const has = wanted.filter((t) => of.has(t));
        if (!has.length) return [];
        if (has.length === wanted.length) full++;
        const score = has.reduce((n, t) => {
          const f = of.get(t) ?? 0;
          return n + (rarity(t) * f * (K + 1)) / (f + K * (1 - B + (B * length) / usual));
        }, 0);
        // Having every word is worth more than having one of them many times.
        return [{ item: items[i] as Item, score: score * (has.length / wanted.length) }];
      });
      const best = (item: Item) =>
        sentencesOf(item)
          .slice(1)
          .map((line) => {
            const has = new Set(terms(line));
            return { line, score: wanted.reduce((n, t) => n + (has.has(t) ? rarity(t) : 0), 0) };
          })
          .reduce((a, b) => (b.score > a.score ? b : a), { line: "", score: 0 }).line;
      return {
        full,
        hits: scored
          .sort((a, b) => b.score - a.score)
          .slice(0, limit)
          .map(({ item }) => ({ item, line: best(item) })),
      };
    },
  };
}
