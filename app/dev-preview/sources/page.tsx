import { SourcesView } from "../../_components/SourcesView";
import { loadPreview } from "../../_lib/devPreview";

export default async function PreviewSources() {
  const { sources, enrichmentSources } = await loadPreview();
  return (
    <SourcesView
      data={sources}
      canImport={false}
      importing={false}
      importError={null}
      enrichment={enrichmentSources}
    />
  );
}
