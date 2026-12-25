"use client";

import { useState } from "react";
import type { ShortlistRow } from "../_lib/view";
import { ShortlistPage } from "./HubViews";
import { BatchControls } from "./ShortlistBatchControls";

/**
 * Fixture-preview shortlist with the batch controls so their layout can be reviewed. Selection and the
 * confirm step are real; starting a search is not: it explains that searches run in the signed-in workspace.
 */
export function PreviewShortlistBatch({ rows }: { rows: ShortlistRow[] }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  return (
    <ShortlistPage
      rows={rows}
      links={{ base: "/dev-preview/prospects", by: "externalId" }}
      prospectsHref="/dev-preview/prospects"
      batch={{
        selected,
        onToggle: (id) =>
          setSelected((cur) => {
            const next = new Set(cur);
            if (!next.delete(id)) next.add(id);
            return next;
          }),
        controls: (
          <BatchControls
            selected={[...selected]}
            names={Object.fromEntries(rows.map((r) => [r.externalId, r.name]))}
            budget={{ liveEnabled: true, limitTenths: 100, spentTenths: 5, reservedTenths: 0 }}
            start={async () => ({
              error:
                "Searches run in the signed-in workspace; the preview does not call a provider.",
            })}
            onDone={() => setSelected(new Set())}
          />
        ),
      }}
    />
  );
}
