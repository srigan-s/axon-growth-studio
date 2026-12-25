import type { RawContact } from "./sources/types";

export type RankedContact = RawContact & { priority: number; reason: string; mentions: number };

const TITLES: { re: RegExp; priority: number; reason: string }[] = [
  {
    re: /comput\w*[- ](?:chem|drug|bio|scien|model)|\bCADD\b|cheminformat|molecular (?:design|model)|modell?ing/i,
    priority: 95,
    reason: "Likely closest to the workflows Axon addresses",
  },
  {
    re: /chief scientific|\bCSO\b|head of (?:research|discovery|r&d)|president.{0,20}(?:research|discovery|r&d)|chief (?:technology|data|digital)/i,
    priority: 90,
    reason: "Senior scientific or technical decision-maker",
  },
  {
    re: /medicinal chem|drug discovery|chemistry|structur\w+ bio|artificial intelligence|machine learning|data scien/i,
    priority: 80,
    reason: "Leads a function that would use or assess the output",
  },
  {
    re: /chief (?:executive|operating|business)|\bCEO\b|founder/i,
    priority: 65,
    reason: "Commercial decision-maker; more relevant at small organizations",
  },
];

const nameKey = (n: string) =>
  n
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z ]/g, "")
    .split(/\s+/)
    // "Michael J Holliday" and "Michael Holliday" are the same person in one organization's papers.
    .filter((part, i) => i === 0 || part.length > 1)
    .join(" ")
    .trim();

/** Merges repeated names and orders by likely relevance. Roles are only ever those stated by the source. */
export function rankContacts(raw: RawContact[], limit = 12): RankedContact[] {
  const merged = new Map<string, RankedContact>();
  for (const c of raw) {
    const title = c.basis === "official_page" ? TITLES.find((t) => t.re.test(c.role)) : undefined;
    const base =
      c.basis === "official_page"
        ? (title ?? { priority: 40, reason: "Listed on the organization's own site" })
        : c.basis === "grant_pi"
          ? { priority: 75, reason: "Leads a relevant funded project" }
          : {
              priority: 55,
              reason: "Author on relevant work. Current role is not confirmed by the paper",
            };
    const key = nameKey(c.name);
    if (!key) continue;
    const old = merged.get(key);
    const mentions = (old?.mentions ?? 0) + 1;
    const next = { ...c, priority: base.priority, reason: base.reason, mentions };
    if (!old || next.priority > old.priority || (c.seenOn ?? "") > (old.seenOn ?? ""))
      merged.set(key, old && old.priority > next.priority ? { ...old, mentions } : next);
    else old.mentions = mentions;
  }
  return [...merged.values()]
    .map((c) => ({
      ...c,
      priority: Math.min(100, c.priority + Math.min(10, 2 * (c.mentions - 1))),
    }))
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name))
    .slice(0, limit);
}
