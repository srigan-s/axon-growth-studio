import { OutreachHub } from "../../_components/HubViews";
import { loadPreview } from "../../_lib/devPreview";

/**
 * `?unchecked=1` previews a workspace with more drafted accounts than the server evaluates: the
 * oldest draft is "unchecked". Fixture only (this route is 404 in production builds).
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ unchecked?: string }>;
}) {
  const { outreachHub } = await loadPreview();
  const partial = (await searchParams).unchecked === "1";
  const data = partial
    ? {
        checked: Math.max(0, outreachHub.drafts.length - 1),
        truncated: true,
        drafts: outreachHub.drafts.map((d, i, all) =>
          i === all.length - 1 ? { ...d, approval: "unchecked" as const } : d,
        ),
      }
    : outreachHub;
  return (
    <OutreachHub
      data={data}
      links={{ base: "/dev-preview/prospects", by: "externalId" }}
      researchHref="/dev-preview/research"
    />
  );
}
