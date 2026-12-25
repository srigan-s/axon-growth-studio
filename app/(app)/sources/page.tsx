"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { SnapshotSummary } from "../../../convex/snapshots";
import { SourcesView } from "../../_components/SourcesView";
import { errorMessage, useWorkspace } from "../../_components/Workspace";
import type { SnapshotView, SourcesPageView } from "../../_lib/view";

const toView = (s: SnapshotSummary): SnapshotView => ({ ...s, key: s._id });

export default function SourcesPage() {
  const ws = useWorkspace();
  const overview = useQuery(api.snapshots.overview, { workspaceId: ws.workspaceId });
  const list = useQuery(api.snapshots.list, { workspaceId: ws.workspaceId });
  const startImport = useMutation(api.ingestion.startPinnedRosterImport);
  const startDataset = useMutation(api.ingestion.startPinnedImport);
  const enrichment = useQuery(api.snapshots.enrichmentOverview, { workspaceId: ws.workspaceId });
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const data: SourcesPageView | undefined =
    overview && list
      ? {
          sourceUrl: overview.sourceUrl,
          pinnedSha256: overview.pinnedSha256,
          activeOrganizations: overview.activeOrganizations,
          historicalOnlyOrganizations: overview.historicalOnlyOrganizations,
          activeSnapshot: overview.activeSnapshot ? toView(overview.activeSnapshot) : null,
          snapshots: list.map(toView),
        }
      : undefined;

  return (
    <SourcesView
      data={data}
      canImport={ws.isAdmin}
      importing={importing}
      importError={error}
      busyDataset={busyKey}
      onImport={async () => {
        setImporting(true);
        setError(null);
        try {
          await startImport({ workspaceId: ws.workspaceId });
        } catch (e) {
          setError(errorMessage(e));
        } finally {
          setImporting(false);
        }
      }}
      enrichment={enrichment?.map((d) => ({
        ...d,
        latestSnapshot: d.latestSnapshot ? toView(d.latestSnapshot) : null,
      }))}
      onImportEnrichment={async (datasetKey) => {
        setBusyKey(datasetKey);
        setError(null);
        try {
          await startDataset({ workspaceId: ws.workspaceId, datasetKey });
        } catch (e) {
          setError(errorMessage(e));
        } finally {
          setBusyKey(null);
        }
      }}
    />
  );
}
