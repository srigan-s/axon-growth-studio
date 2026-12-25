import { ResearchHub } from "../../_components/HubViews";
import { loadPreview } from "../../_lib/devPreview";

export default async function Page() {
  const { activity } = await loadPreview();
  return (
    <ResearchHub
      activity={activity}
      links={{ base: "/dev-preview/prospects", by: "externalId" }}
      budget={null}
    />
  );
}
