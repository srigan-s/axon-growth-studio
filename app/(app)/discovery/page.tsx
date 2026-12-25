"use client";

import { useMutation, useQuery } from "convex/react";
import { Database, FlaskConical, Radar } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { human } from "../../../domain/stages";
import { PageHeader, Section } from "../../_components/kit";
import {
  DispositionBadge,
  Fit,
  Loading,
  label,
  OrgLink,
  Select,
  StarButton,
  StatusBadge,
  useTask,
  useUrlState,
} from "../../_components/studio";
import { EmptyState, IndeterminateBar, Notice } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";
import { formatDuration, formatInt, formatTimestamp } from "../../_lib/format";

export default function DiscoveryPage() {
  const { workspaceId } = useWorkspace();
  const runs = useQuery(api.ingest.runs, { workspaceId });
  const orgs = useQuery(api.organizations.list, { workspaceId });
  const strategies = useQuery(api.strategies.list, { workspaceId });
  const batch = useMutation(api.strategies.runBatch);
  const load = useMutation(api.ingest.loadSnapshot);
  const cancel = useMutation(api.ingest.cancel);
  const star = useMutation(api.organizations.setShortlisted);
  const research = useMutation(api.research.start);
  const { busy, run, feedback } = useTask();
  const { get, set } = useUrlState();
  const [choice, setChoice] = useState("");
  if (!runs || !orgs || !strategies) return <Loading what="discovery" />;
  const byId = new Map(orgs.map((o) => [o._id, o]));
  const strategyId = strategies.find((s) => s._id === choice)?._id ?? strategies[0]?._id;
  const current =
    runs.find((r) => r._id === get("run")) ?? runs.find((r) => r.kind === "batch") ?? runs[0];
  const start = () =>
    strategyId &&
    run("batch", async () => {
      set({ run: await batch({ workspaceId, strategyId }) });
    });
  const facts: [string, string][] = current
    ? [
        ["Started", formatTimestamp(current.startedAt)],
        [
          "Runtime",
          current.finishedAt
            ? formatDuration(current.finishedAt - current.startedAt)
            : "Still running",
        ],
        ...(current.kind === "batch"
          ? ([
              [
                "Strategy",
                `${current.strategyName ?? "Unknown"}, version ${current.strategyVersion ?? 1}`,
              ],
              ["Considered", formatInt(current.total)],
              ["Matched the strategy", formatInt(current.eligible ?? 0)],
              ["Returned", formatInt(current.picks.length)],
            ] as [string, string][])
          : ([
              ["Records processed", `${formatInt(current.done)} of ${formatInt(current.total)}`],
              ["Added", formatInt(current.added)],
              ["Updated", formatInt(current.updated)],
              ["Duplicates skipped", formatInt(current.duplicates)],
            ] as [string, string][])),
        ["Outside API calls", formatInt(current.apiCalls)],
        ["Errors", formatInt(current.errors.length)],
      ]
    : [];
  return (
    <>
      <PageHeader
        title="Discovery"
        sub="Run a strategy against the directory, then decide who deserves research."
        actions={
          <Link className="btn" href="/strategies">
            Edit strategies
          </Link>
        }
      />
      {feedback}
      {orgs.length === 0 ? (
        <EmptyState
          title="Load organizations first"
          icon={<Database size={22} aria-hidden />}
          action={
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => run("load", () => load({ workspaceId }), "Loading started")}
            >
              {busy ? "Starting…" : "Load public snapshot"}
            </button>
          }
        >
          The snapshot holds real organizations and their public research records.
        </EmptyState>
      ) : (
        <form
          className="launch"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <Select
            name="Strategy"
            value={strategyId ?? ""}
            onChange={setChoice}
            options={strategies.map((s) => ({
              value: s._id,
              label: `${s.name} (${s.eligible} match)`,
            }))}
          />
          <button type="submit" className="btn btn-primary" disabled={busy !== null || !strategyId}>
            <Radar size={15} aria-hidden /> {busy === "batch" ? "Running…" : "Discover next batch"}
          </button>
          <p className="muted small">
            Batches rank stored evidence. They use no AI and cost nothing.
          </p>
        </form>
      )}
      {current ? (
        <div className="grid-main">
          <div>
            <Section
              id="result"
              title={
                current.kind === "batch"
                  ? (current.strategyName ?? "Batch")
                  : human(current.kind) + " load"
              }
              action={<StatusBadge status={current.status} />}
            >
              {current.status === "running" ? (
                <div className="stack">
                  <IndeterminateBar />
                  <div className="row">
                    <span className="num">
                      {current.done} of {current.total} processed
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        run(
                          "cancel",
                          () => cancel({ workspaceId, runId: current._id }),
                          "Run cancelled",
                        )
                      }
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
              {current.picks.length ? (
                <div className="tbl-wrap">
                  <table className="tbl org-tbl">
                    <thead>
                      <tr>
                        <th>
                          <span className="sr-only">Shortlist</span>
                        </th>
                        <th>Organization</th>
                        <th>Why it is here</th>
                        <th>Fit for this strategy</th>
                        <th>
                          <span className="sr-only">Research</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {current.picks.map((p) => {
                        const o = byId.get(p.organizationId);
                        if (!o) return null;
                        return (
                          <tr key={p.organizationId}>
                            <td>
                              <StarButton
                                on={o.shortlisted}
                                name={o.name}
                                onClick={() =>
                                  run(o._id, () =>
                                    star({
                                      workspaceId,
                                      organizationId: o._id,
                                      shortlisted: !o.shortlisted,
                                    }),
                                  )
                                }
                              />
                            </td>
                            <td>
                              <OrgLink id={o._id} name={o.name} tab="qualification" />
                              <span className="sub">
                                {label(o.orgType)}
                                {o.country ? ` · ${o.country}` : ""}
                              </span>
                              <DispositionBadge value={o.disposition} />
                            </td>
                            <td>
                              {p.reason === "exploration"
                                ? "New to this strategy"
                                : "Follow-up: strong and shown before"}
                            </td>
                            <td>
                              <Fit fit={p.observedFit} coverage={p.coverage} />
                            </td>
                            <td>
                              {o.researchStatus === "none" ||
                              o.researchStatus === "failed" ||
                              o.researchStatus === "cancelled" ? (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={busy !== null}
                                  aria-label={`Research ${o.name}`}
                                  onClick={() =>
                                    run(
                                      `r${o._id}`,
                                      () =>
                                        research({
                                          workspaceId,
                                          organizationId: o._id,
                                          fresh: true,
                                          mode: "rules",
                                        }),
                                      `Research started for ${o.name}`,
                                    )
                                  }
                                >
                                  <FlaskConical size={13} aria-hidden /> Research
                                </button>
                              ) : (
                                <StatusBadge status={o.researchStatus} />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : current.status === "completed" && current.kind === "batch" ? (
                <EmptyState title="No organizations matched">
                  Relax the strategy's criteria and run it again.
                </EmptyState>
              ) : current.status === "completed" ? (
                <p className="muted">
                  This run updated the directory. Choose a strategy above to pick a batch from it.
                </p>
              ) : null}
              {current.errors.length ? (
                <Notice tone="error" title="Errors in this run">
                  <ul>
                    {current.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </Notice>
              ) : null}
            </Section>
          </div>
          <div>
            <Section id="facts" title="Run details" tone="panel">
              <dl className="counts">
                {facts.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd className="num">{v}</dd>
                  </div>
                ))}
              </dl>
              {current.providers.length ? (
                <>
                  <h3 className="mini-h">Sources</h3>
                  <p>{current.providers.join(", ")}</p>
                </>
              ) : null}
              {current.queries.length ? (
                <>
                  <h3 className="mini-h">Queries</h3>
                  <ul className="fact-list">
                    {current.queries.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {current.exclusions.length ? (
                <>
                  <h3 className="mini-h">Left out, by first reason</h3>
                  <dl className="counts">
                    {current.exclusions.map((x) => (
                      <div key={x.reason}>
                        <dt>{x.reason}</dt>
                        <dd className="num">{x.count}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : null}
            </Section>
            <Section id="history" title="Past runs" tone="panel">
              <ul className="plain-list">
                {runs.map((r) => (
                  <li key={r._id}>
                    <button
                      type="button"
                      className="list-btn"
                      aria-current={r._id === current._id ? "true" : undefined}
                      onClick={() => set({ run: r._id })}
                    >
                      <span>{r.strategyName ?? `${human(r.kind)} load`}</span>
                      <span className="sub">
                        {formatTimestamp(r.startedAt)} ·{" "}
                        {r.kind === "batch" ? `${r.picks.length} returned` : `${r.added} added`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        </div>
      ) : null}
    </>
  );
}
