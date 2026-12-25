import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "../../_components/kit";
import { PeopleTab, PreviewDiscoveryControls } from "../../_components/PeopleTab";
import peopleStyles from "../../_components/PeopleTab.module.css";
import { Badge } from "../../_components/ui";
import { type IntrosPreviewVariant, syntheticIntros } from "../../_lib/introsPreview";
import { type PeoplePreviewVariant, syntheticPeople } from "../../_lib/peoplePreview";

/**
 * The one reproducible demonstration of People & Introductions: a FICTIONAL organization with fictional
 * leaders, stakeholders, candidates, direct and intermediary paths, potential introductions and a
 * populated network. It is rendered by the same components as the signed-in workspace, with every
 * mutation disabled. It is never attached to a real ACO, and a real ACO page never shows these people.
 * Entry point: /dev-preview/demo (variants: ?people=, ?intros=, ?confirm=delete).
 */
const DEMO_NAME = "Example Synthetic ACO";
const DEMO_ID = "SYN-0001";
const DEMO_NOW = 1_800_000_000_000;

const PEOPLE = ["full", "empty", "running", "failed", "partial", "off"] as const;
const INTROS = ["full", "empty", "nopaths", "truncated", "stale"] as const;

export default async function Demo({
  searchParams,
}: {
  searchParams: Promise<{ people?: string; intros?: string; confirm?: string }>;
}) {
  const q = await searchParams;
  const people = (PEOPLE as readonly string[]).includes(q.people ?? "") ? q.people : "full";
  const intros = (INTROS as readonly string[]).includes(q.intros ?? "") ? q.intros : "full";
  return (
    <div className={peopleStyles.page}>
      <PageHeader
        eyebrow="Demonstration"
        title="People & Introductions"
        sub={
          <>
            <Badge tone="warning">Fictional data</Badge> {DEMO_NAME} ({DEMO_ID}). Real organizations
            are in <Link href="/dev-preview/prospects">Accounts</Link>.
          </>
        }
        icon={<FlaskConical size={22} aria-hidden />}
      />
      <PeopleTab
        preview
        previewDeleteOpen={q.confirm === "delete"}
        intros={syntheticIntros(intros as IntrosPreviewVariant, DEMO_NOW)}
        data={syntheticPeople(
          DEMO_NAME,
          "https://www.demo-aco.example/leadership",
          people as PeoplePreviewVariant,
          DEMO_NOW,
        )}
        controls={
          <PreviewDiscoveryControls
            hasResult={people === "full"}
            unretrieved={people === "partial"}
          />
        }
      />
    </div>
  );
}
