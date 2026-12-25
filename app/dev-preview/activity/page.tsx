import { ActivityPanel } from "../../_components/ActivityPanel";
import styles from "../../_components/ActivityPanel.module.css";
import { PageHeader } from "../../_components/kit";
import { loadPreview } from "../../_lib/devPreview";

export default async function Page() {
  const { activity } = await loadPreview();
  return (
    <div className={styles.page}>
      <PageHeader title="Agent activity" eyebrow="Agent observability" />
      <ActivityPanel
        data={activity}
        orgHref={(o) => `/dev-preview/prospects/${o.externalId}`}
        showOrg
      />
    </div>
  );
}
