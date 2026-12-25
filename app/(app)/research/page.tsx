"use client";

import { useMutation, useQuery } from "convex/react";
import { FlaskConical } from "lucide-react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { PageHeader, Section } from "../../_components/kit";
import { RunView } from "../../_components/RunView";
import { Loading, OrgLink, StatusBadge, useTask, useUrlState } from "../../_components/studio";
import { EmptyState, Notice } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";
import { formatTimestamp, formatUsd } from "../../_lib/format";

export default function ResearchPage() {
  const { workspaceId } = useWorkspace();
  const runs = useQuery(api.research.runs, { workspaceId });
  const orgs = useQuery(api.organizations.list, { workspaceId });
  const settings = useQuery(api.settings.get, { workspaceId });
  const start = useMutation(api.research.start);
  const { busy, run, feedback } = useTask();
  const { get, set } = useUrlState();
  const [org, setOrg] = useState("");
  const [fresh, setFresh] = useState(true);
  const [model, setModel] = useState(false);
  if (!runs || !orgs || !settings) return <Loading what="research" />;
  const choices = [...orgs]
    .filter((o) => o.researchStatus !== "running")
    .sort((a, b) => Number(b.shortlisted) - Number(a.shortlisted) || a.name.localeCompare(b.name));
  const current = runs.find((r) => r._id === get("run")) ?? runs[0];
  return (
    <>
      <PageHeader
        title="Research"
        sub="Seven agents collect public sources, check every claim against its source, rescore the organization and prepare a pilot."
      />
      {feedback}
      <form
        className="launch"
        onSubmit={(e) => {
          e.preventDefault();
          void run("start", async () => {
            const id = await start({
              workspaceId,
              organizationId: org as Id<"organizations">,
              fresh,
              mode: model ? "model" : "rules",
            });
            set({ run: id });
          });
        }}
      >
        <label className="field">
          <span>Organization</span>
          <select required value={org} onChange={(e) => setOrg(e.target.value)}>
            <option value="">Choose an organization</option>
            {(["Shortlisted", "All others"] as const).map((g, i) => (
              <optgroup key={g} label={g}>
                {choices
                  .filter((o) => o.shortlisted === (i === 0))
                  .map((o) => (
                    <option key={o._id} value={o._id}>
                      {o.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={fresh} onChange={(e) => setFresh(e.target.checked)} />{" "}
          Fetch fresh public sources
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={model}
            disabled={!settings.modelAvailable}
            onChange={(e) => setModel(e.target.checked)}
          />{" "}
          Add AI reading{settings.modelAvailable ? "" : " (no API key set)"}
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy !== null || !org}>
          <FlaskConical size={15} aria-hidden /> {busy ? "Starting…" : "Start research"}
        </button>
      </form>
      {current ? (
        <div className="grid-side">
          <Section id="runs" title="Runs" tone="panel">
            <ul className="plain-list scroll-list">
              {runs.map((r) => (
                <li key={r._id}>
                  <button
                    type="button"
                    className="list-btn"
                    aria-current={r._id === current._id ? "true" : undefined}
                    onClick={() => set({ run: r._id })}
                  >
                    <span className="row">
                      <span>{r.orgName}</span>
                      <StatusBadge status={r.status} />
                    </span>
                    <span className="sub">
                      {formatTimestamp(r.startedAt)} · {formatUsd(r.costMicros)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
          <Section
            id="run"
            title={current.orgName}
            action={<OrgLink id={current.organizationId} name="Open workspace" />}
          >
            <RunView run={current} />
          </Section>
        </div>
      ) : (
        <EmptyState title="No research yet">
          Choose an organization above. A run usually takes under ten seconds without AI reading.
        </EmptyState>
      )}
      <Notice
        compact
        title="These are recorded steps of a workflow, not agents that keep running. A failed source is reported as a warning and never filled in."
      />
    </>
  );
}
