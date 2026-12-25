/** Pure directory filtering and ordering, shared by the Convex query and the fixture preview. */
export type DirectoryFilter = {
  search?: string | undefined;
  state?: string | undefined;
  track?: "basic" | "enhanced" | undefined;
};

type Filterable = {
  name: string;
  externalId: string;
  states: readonly string[];
  track: "basic" | "enhanced" | "unknown";
};

export function filterAndSort<T extends Filterable>(
  rows: readonly T[],
  filter: DirectoryFilter,
): T[] {
  const needle = filter.search?.trim().toLowerCase() ?? "";
  const state = filter.state?.trim().toUpperCase();
  return rows
    .filter((row) => {
      if (
        needle &&
        !row.name.toLowerCase().includes(needle) &&
        !row.externalId.toLowerCase().includes(needle)
      ) {
        return false;
      }
      if (state && !row.states.includes(state)) return false;
      if (filter.track && row.track !== filter.track) return false;
      return true;
    })
    .sort(
      (a, b) =>
        a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
        a.externalId.localeCompare(b.externalId),
    );
}

export type DirectoryFacets = { states: string[]; basic: number; enhanced: number };

/** Option lists for filters, computed over the unfiltered set. */
export function facetsOf(rows: readonly Filterable[]): DirectoryFacets {
  const states = new Set<string>();
  let basic = 0;
  let enhanced = 0;
  for (const row of rows) {
    for (const s of row.states) states.add(s);
    if (row.track === "basic") basic++;
    if (row.track === "enhanced") enhanced++;
  }
  return { states: [...states].sort(), basic, enhanced };
}
