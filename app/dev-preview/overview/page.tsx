import { OverviewPage } from "../../_components/OverviewPage";
import { accountsRoutes } from "../../_lib/accountsRoutes";
import { loadPreview } from "../../_lib/devPreview";

export default async function Page() {
  const { overview, activity } = await loadPreview();
  // Recorded drafts do not have independent timestamps in the fixtures.
  const recentActivity = activity.runs
    .flatMap((run) =>
      run.completedAt === null
        ? []
        : [
            {
              id: run.id,
              kind: "research" as const,
              title: `Research ${run.status}`,
              organization: run.name,
              at: run.completedAt,
            },
          ],
    )
    .sort((a, b) => b.at - a.at)
    .slice(0, 3);
  return (
    <OverviewPage
      data={overview}
      orgHref={(o) => `/dev-preview/prospects/${o.externalId}`}
      {...accountsRoutes("/dev-preview")}
      recentActivity={recentActivity}
      activityHref="/dev-preview/activity"
      hrefs={{
        research: "/dev-preview/research",
        outreach: "/dev-preview/outreach",
        shortlist: "/dev-preview/shortlist",
      }}
      people={null}
      credits={null}
    />
  );
}
