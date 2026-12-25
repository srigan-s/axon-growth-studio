"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { Suspense, useRef } from "react";
import { api } from "../../../convex/_generated/api";
import { DirectoryView } from "../../_components/DirectoryView";
import { useWorkspace } from "../../_components/Workspace";
import { useDirectoryQuery } from "../../_lib/useDirectoryQuery";
import { type DirectoryPageView, PAGE_SIZE } from "../../_lib/view";

function Directory() {
  const ws = useWorkspace();
  const [query, update] = useDirectoryQuery();
  const result = useQuery(api.organizations.list, {
    workspaceId: ws.workspaceId,
    status: query.status,
    limit: PAGE_SIZE,
    ...(query.search ? { search: query.search } : {}),
    ...(query.state ? { state: query.state } : {}),
    ...(query.track ? { track: query.track } : {}),
    sort: query.sort,
    ...(query.evidence ? { evidence: query.evidence } : {}),
    ...(query.financial ? { financial: query.financial } : {}),
    ...(query.vbc ? { vbc: query.vbc } : {}),
    ...(query.minScale ? { minScale: query.minScale } : {}),
    ...(query.offset > 0 ? { cursor: String(query.offset) } : {}),
  });
  // Keep the previous page on screen while a new filter loads (no flicker to the skeleton).
  const last = useRef<DirectoryPageView | undefined>(undefined);
  if (result) {
    last.current = {
      items: result.items.map((o) => ({ ...o, key: o._id })),
      total: result.total,
      facets: result.facets,
      truncated: result.truncated,
    };
  }
  return (
    <DirectoryView
      accountsBase=""
      page={last.current}
      query={query}
      onQuery={update}
      hrefFor={(row) => `/prospects/${row.key}`}
      emptyHint={
        ws.isAdmin ? (
          <>
            Import the CMS roster from <Link href="/sources">Data sources</Link>.
          </>
        ) : (
          "An administrator needs to import the roster."
        )
      }
    />
  );
}

export default function ProspectsPage() {
  return (
    <Suspense fallback={null}>
      <Directory />
    </Suspense>
  );
}
