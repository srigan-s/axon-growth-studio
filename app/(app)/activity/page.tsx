"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { human } from "../../../domain/stages";
import { Evaluation } from "../../_components/Evaluation";
import { KpiStrip, PageHeader } from "../../_components/kit";
import { Loading, OrgLink, Segments, StatusBadge, useUrlState } from "../../_components/studio";
import { EmptyState } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";
import { formatDuration, formatInt, formatTimestamp, formatUsd } from "../../_lib/format";

const VIEWS = [
  { value: "agents", label: "Agent runs" },
  { value: "evaluation", label: "Evaluation" },
  { value: "audit", label: "Audit log" },
] as const;
const act = (s: string) => human(s.replace(/[._]/g, " "));

function Agents() {
  const { workspaceId } = useWorkspace();
  const runs = useQuery(api.research.runs, { workspaceId });
  if (!runs) return <Loading what="agent runs" />;
  const rows = runs.flatMap((r) => r.agents.map((a) => ({ ...a, orgName: r.orgName })));
  const sum = (f: (a: (typeof rows)[number]) => number) => rows.reduce((n, a) => n + f(a), 0);
  if (!rows.length)
    return (
      <EmptyState title="No agent runs yet">
        Start research on an organization to see each step here.
      </EmptyState>
    );
  return (
    <>
      <KpiStrip
        label="Agent totals"
        items={[
          { value: runs.length, label: "Research runs" },
          { value: formatInt(sum((a) => a.toolCalls)), label: "Tool calls" },
          { value: formatInt(sum((a) => a.claimsExtracted)), label: "Claims kept" },
          { value: formatInt(sum((a) => a.claimsRejected)), label: "Claims rejected" },
          { value: formatInt(sum((a) => Math.max(0, a.attempts - 1))), label: "Retries" },
          { value: formatUsd(sum((a) => a.costMicros)), label: "AI spend" },
        ]}
      />
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Agent</th>
              <th>Organization</th>
              <th>Status</th>
              <th>Result</th>
              <th>Tool calls</th>
              <th>Sources</th>
              <th>Claims kept / rejected</th>
              <th>Model</th>
              <th>Tokens</th>
              <th>Cost</th>
              <th>Time</th>
              <th>Attempts</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 140).map((a) => (
              <tr key={a._id}>
                <td>{human(a.agent)}</td>
                <td>
                  <OrgLink id={a.organizationId} name={a.orgName} tab="activity" />
                </td>
                <td>
                  <StatusBadge status={a.status} />
                </td>
                <td className="quote">
                  {a.error ?? a.result ?? a.steps.at(-1)?.text ?? "Waiting"}
                </td>
                <td className="num">{a.toolCalls}</td>
                <td className="num">{a.sources}</td>
                <td className="num">
                  {a.claimsExtracted} / {a.claimsRejected}
                </td>
                <td>{a.model ?? "None"}</td>
                <td className="num">{formatInt(a.inputTokens + a.outputTokens)}</td>
                <td className="num">{formatUsd(a.costMicros)}</td>
                <td className="num">
                  {a.startedAt && a.finishedAt ? formatDuration(a.finishedAt - a.startedAt) : "—"}
                </td>
                <td className="num">{a.attempts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 140 ? (
        <p className="muted small">
          Showing the latest 140 of {rows.length} agent records. Older ones are in each
          organization's Activity tab.
        </p>
      ) : null}
    </>
  );
}

function Audit() {
  const { workspaceId } = useWorkspace();
  const rows = useQuery(api.dashboard.activity, { workspaceId });
  if (!rows) return <Loading what="audit log" />;
  if (!rows.length)
    return (
      <EmptyState title="Nothing recorded yet">
        Changes, approvals and runs are listed here.
      </EmptyState>
    );
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>When</th>
            <th>What</th>
            <th>On</th>
            <th>Details</th>
            <th>Who</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r._id}>
              <td className="nowrap">{formatTimestamp(r.at)}</td>
              <td>{act(r.action)}</td>
              <td>{r.target}</td>
              <td>{r.details}</td>
              <td>{r.actor}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ActivityPage() {
  const { get, set } = useUrlState();
  const view = VIEWS.find((v) => v.value === get("view"))?.value ?? "agents";
  return (
    <>
      <PageHeader
        title="Agent activity"
        sub="A traceable history of runs, checks and decisions. Hidden model reasoning is not recorded or shown."
      />
      <Segments
        label="Activity view"
        value={view}
        onChange={(v) => set({ view: v })}
        options={[...VIEWS]}
      />
      <div className="tab-body">
        {view === "agents" ? <Agents /> : view === "audit" ? <Audit /> : <Evaluation />}
      </div>
    </>
  );
}
