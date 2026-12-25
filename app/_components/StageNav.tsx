import { Check, Circle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export type TabKey = "overview" | "research" | "people" | "opportunities" | "outreach" | "activity";

export const parseTab = (v: string | null | undefined): TabKey =>
  v === "research" ||
  v === "people" ||
  v === "opportunities" ||
  v === "outreach" ||
  v === "activity"
    ? v
    : "overview";
export type Stage = { label: string; tab: TabKey; status: string; done: boolean };

export const TAB_LABEL: Record<TabKey, string> = {
  overview: "Overview",
  research: "Research",
  people: "People & Introductions",
  opportunities: "Opportunities",
  outreach: "Outreach",
  activity: "Activity",
};

/**
 * The seller journey for one prospect: every stage shows its real state, so the path
 * Directory → Qualification → Research → Signals → Opportunities → Outreach → Approval → Brief
 * is visible and each stage links to where it lives.
 */
export function StageNav({
  stages,
  active,
  hrefFor,
}: {
  stages: Stage[];
  active: TabKey;
  hrefFor: (tab: TabKey) => string;
}) {
  return (
    <nav className="stages" aria-label="Prospect workflow stages">
      <ol>
        {stages.map((s, i) => (
          <li key={s.label} className={s.done ? "stage done" : "stage"}>
            <Link
              href={hrefFor(s.tab)}
              aria-current={s.tab === active && stageIsFirstOfTab(stages, i) ? "step" : undefined}
            >
              <span className="stage-dot" aria-hidden>
                {s.done ? <Check size={11} /> : <Circle size={9} />}
              </span>
              <span className="stage-label">{s.label}</span>
              <span className="stage-status">{s.status}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

const stageIsFirstOfTab = (stages: Stage[], i: number) =>
  stages.findIndex((s) => s.tab === stages[i]?.tab) === i;

export function TabBar({
  active,
  hrefFor,
}: {
  active: TabKey;
  hrefFor: (tab: TabKey) => string;
}): ReactNode {
  return (
    <nav className="tabs" aria-label="Organization sections">
      <ul className="journey">
        {(Object.keys(TAB_LABEL) as TabKey[]).map((tab) => (
          <li
            key={tab}
            className={
              tab === "activity"
                ? "journey-audit"
                : tab === "outreach"
                  ? "journey-step journey-last"
                  : "journey-step"
            }
          >
            {tab === active ? (
              <span aria-current="page" className="tab tab-on">
                {TAB_LABEL[tab]}
              </span>
            ) : (
              <Link className="tab" href={hrefFor(tab)}>
                {TAB_LABEL[tab]}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function computeStages(args: {
  coverage: number;
  run: {
    status: string;
    result: {
      findings: { kind: string; signal: string | null }[];
      opportunities: unknown[];
    } | null;
  } | null;
  hasDraft: boolean;
  approval: "none" | "approved" | "stale";
  hasResearch: boolean;
}): Stage[] {
  const facts = args.run?.result?.findings.filter((f) => f.kind === "fact") ?? [];
  const signals = facts.filter((f) => f.signal !== null).length;
  const opps = args.run?.result?.opportunities.length ?? 0;
  const researched = args.run?.status === "completed";
  return [
    { label: "Directory", tab: "overview", status: "CMS roster", done: true },
    { label: "Qualification", tab: "overview", status: `${args.coverage}% coverage`, done: true },
    {
      label: "AI research",
      tab: "research",
      status: researched ? `${facts.length} facts` : args.run ? args.run.status : "not run",
      done: researched,
    },
    {
      label: "Buying signals",
      tab: "research",
      status: researched ? `${signals} found` : "—",
      done: researched && signals > 0,
    },
    {
      label: "Workflow opportunities",
      tab: "opportunities",
      status: researched ? `${opps} ideas` : "—",
      done: researched && opps > 0,
    },
    {
      label: "Outreach",
      tab: "outreach",
      status: args.hasDraft ? "draft ready" : args.hasResearch ? "no draft" : "needs research",
      done: args.hasDraft,
    },
    {
      label: "Approval",
      tab: "outreach",
      status:
        args.approval === "approved" ? "approved" : args.approval === "stale" ? "stale" : "pending",
      done: args.approval === "approved",
    },
    {
      label: "Discovery brief",
      tab: "outreach",
      status: researched ? "available" : "needs research",
      done: researched && args.approval === "approved",
    },
  ];
}

const NEXT_TAB: Partial<Record<TabKey, TabKey>> = {
  overview: "research",
  research: "opportunities",
  opportunities: "outreach",
};

/** The next stage after `active`, for the header button. Navigation only: it never gates or completes a stage. */
export const nextTab = (active: TabKey): TabKey | undefined => NEXT_TAB[active];
