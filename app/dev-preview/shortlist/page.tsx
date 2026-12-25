import { ShortlistPage } from "../../_components/HubViews";
import { PreviewShortlistBatch } from "../../_components/PreviewShortlistBatch";
import { loadPreview } from "../../_lib/devPreview";

/**
 * The preview has no shortlist to edit, so the default is the empty state. `?batch=1` lists the first
 * four directory accounts so the decision-maker batch controls can be reviewed; nothing is stored.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string }>;
}) {
  const { batch } = await searchParams;
  if (batch === "1") {
    const preview = await loadPreview();
    const rows = preview.rows.slice(0, 4).map((r) => ({
      organizationId: r.externalId,
      externalId: r.externalId,
      name: r.name,
      states: r.states,
      addedAt: 0,
      coverage: r.q.coverage,
      observedFit: r.q.observedFit,
      disposition: r.q.disposition.label,
      researched: r.research != null,
    }));
    return <PreviewShortlistBatch rows={rows} />;
  }
  return (
    <ShortlistPage
      rows={[]}
      links={{ base: "/dev-preview/prospects", by: "externalId" }}
      prospectsHref="/dev-preview/prospects"
    />
  );
}
