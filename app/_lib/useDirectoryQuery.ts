"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useRef } from "react";
import type { DirectoryQuery } from "./view";

/** Directory filters live in the URL, so a filtered view can be shared and survives reload. */
export function useDirectoryQuery(): [DirectoryQuery, (patch: Partial<DirectoryQuery>) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const search = params.get("q") ?? "";
  const state = params.get("state") ?? "";
  const trackParam = params.get("track");
  const statusParam = params.get("status");
  const offsetParam = Number(params.get("offset") ?? "0");
  const sortParam = params.get("sort");
  const evidenceParam = params.get("evidence");
  const financialParam = params.get("financial");
  const vbcParam = params.get("vbc");
  const scaleParam = Number(params.get("scale") ?? "0");

  const query = useMemo<DirectoryQuery>(
    () => ({
      search,
      state,
      track: trackParam === "basic" || trackParam === "enhanced" ? trackParam : "",
      status: statusParam === "historical_only" ? "historical_only" : "active",
      offset: Number.isInteger(offsetParam) && offsetParam > 0 ? offsetParam : 0,
      sort:
        sortParam === "name" || sortParam === "scale" || sortParam === "fit"
          ? sortParam
          : "qualification",
      evidence: evidenceParam === "py2024" ? "py2024" : "",
      financial: financialParam === "earned" ? "earned" : "",
      vbc: vbcParam === "differentiated" ? "differentiated" : "",
      minScale: scaleParam === 50 || scaleParam === 75 || scaleParam === 100 ? scaleParam : 0,
    }),
    [
      search,
      state,
      trackParam,
      statusParam,
      offsetParam,
      sortParam,
      evidenceParam,
      financialParam,
      vbcParam,
      scaleParam,
    ],
  );

  // Successive updates before the URL catches up must compose, not overwrite each other.
  const latest = useRef(query);
  latest.current = query;

  const update = useCallback(
    (patch: Partial<DirectoryQuery>) => {
      const next = { ...latest.current, ...patch };
      latest.current = next;
      const out = new URLSearchParams();
      if (next.search) out.set("q", next.search);
      if (next.state) out.set("state", next.state);
      if (next.track) out.set("track", next.track);
      if (next.status === "historical_only") out.set("status", "historical_only");
      if (next.sort !== "qualification") out.set("sort", next.sort);
      if (next.evidence) out.set("evidence", next.evidence);
      if (next.financial) out.set("financial", next.financial);
      if (next.vbc) out.set("vbc", next.vbc);
      if (next.minScale) out.set("scale", String(next.minScale));
      if (next.offset > 0) out.set("offset", String(next.offset));
      const qs = out.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname],
  );
  return [query, update];
}
