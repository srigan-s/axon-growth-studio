"use client";

import { useMemo } from "react";
import { facetsOf, filterAndSort } from "../../domain/directory";
import { filterAndSortByQualification } from "../../domain/qualification/assemble";
import { useDirectoryQuery } from "../_lib/useDirectoryQuery";
import { type DirectoryRow, PAGE_SIZE } from "../_lib/view";
import { DirectoryView } from "./DirectoryView";

/** Same view as the live directory; filtering uses the same pure module as the Convex query. */
export function PreviewDirectory({ rows }: { rows: DirectoryRow[] }) {
  const [query, update] = useDirectoryQuery();
  const facets = useMemo(() => facetsOf(rows), [rows]);
  const page = useMemo(() => {
    const matching = query.status === "active" ? rows : [];
    const filtered = filterAndSortByQualification(
      filterAndSort(matching, {
        search: query.search,
        state: query.state,
        ...(query.track ? { track: query.track } : {}),
      }),
      {
        sort: query.sort,
        evidence: query.evidence || undefined,
        financial: query.financial || undefined,
        vbc: query.vbc || undefined,
        minScale: query.minScale || undefined,
      },
    );
    return {
      items: filtered.slice(query.offset, query.offset + PAGE_SIZE),
      total: filtered.length,
      facets,
      truncated: false,
    };
  }, [rows, facets, query]);
  return (
    <DirectoryView
      accountsBase="/dev-preview"
      page={page}
      query={query}
      onQuery={update}
      hrefFor={(row) => `/dev-preview/prospects/${row.key}`}
    />
  );
}
