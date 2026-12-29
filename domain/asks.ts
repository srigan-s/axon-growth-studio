/**
 * Field notes: what each customer asked for, one line each. When a second company asks for the same thing it
 * is worth building once for everyone. People decide what is the same by picking an earlier line. The key
 * only catches the same words typed with other capitals or punctuation, so nothing is merged by guessing.
 */
export interface Ask {
  organizationId: string;
  company: string;
  ask: string;
  at: number;
}
export interface AskGroup {
  key: string;
  /** As it was first written down. */
  ask: string;
  companies: { id: string; name: string }[];
  latest: number;
}

export const ASK_LENGTH = 140;
/** This many companies make a request worth building once for everyone. */
export const BUILD_ONCE = 2;

const words = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
export const askKey = (s: string) => words(s).join(" ");

/** Most companies first, then the newest. A company that asks twice still counts once. */
export function groupAsks(asks: readonly Ask[]): AskGroup[] {
  const groups = new Map<string, AskGroup>();
  for (const a of [...asks].sort((x, y) => x.at - y.at)) {
    const key = askKey(a.ask);
    const group = groups.get(key) ?? { key, ask: a.ask, companies: [], latest: a.at };
    if (!group.companies.some((c) => c.id === a.organizationId))
      group.companies.push({ id: a.organizationId, name: a.company });
    group.latest = a.at;
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (x, y) => y.companies.length - x.companies.length || y.latest - x.latest,
  );
}

/** What other companies asked for that this one hasn't, closest to the typed words first. */
export function suggestAsks(groups: readonly AskGroup[], organizationId: string, typed: string) {
  const typing = words(typed).filter((w) => w.length > 2);
  const shared = (g: AskGroup) =>
    typing.filter((t) => g.key.split(" ").some((w) => w.startsWith(t))).length;
  return groups
    .filter((g) => !g.companies.some((c) => c.id === organizationId))
    .map((group) => ({ group, shared: shared(group) }))
    .sort((x, y) => y.shared - x.shared)
    .map((x) => x.group);
}
