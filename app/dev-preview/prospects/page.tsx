import { Suspense } from "react";
import { PreviewDirectory } from "../../_components/PreviewDirectory";
import { loadPreview } from "../../_lib/devPreview";

export default async function PreviewProspects() {
  const { rows } = await loadPreview();
  return (
    <Suspense fallback={null}>
      <PreviewDirectory rows={rows} />
    </Suspense>
  );
}
