"use client";

import { useMutation, useQuery } from "convex/react";
import { Database, FlaskConical, Pencil, Plus, Radar } from "lucide-react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { StrategyConfig } from "../../../domain/strategy";
import { STRATEGY_TEMPLATES } from "../../../domain/templates";
import { Drawer, PageHeader, Section } from "../../_components/kit";
import { type StrategyDraft, StrategyEditor } from "../../_components/StrategyEditor";
import {
  DispositionBadge,
  Fit,
  Loading,
  label,
  OrgLink,
  StarButton,
  StatusBadge,
  useTask,
  useUrlState,
} from "../../_components/studio";
import { EmptyState, IndeterminateBar, Notice } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";
import { formatTimestamp } from "../../_lib/format";

const BLANK = {
  key: "blank",
  name: "",
  description: "",
  config: StrategyConfig.parse({}),
};

/** Pick a strategy, run it against the directory, then decide who deserves research. */
export default function DiscoveryPage() {
  const { workspaceId } = useWorkspace();
  const runs = useQuery(api.ingest.runs, { workspaceId });
  const orgs = useQuery(api.organizations.list, { workspaceId });
  const strategies = useQuery(api.strategies.list, { workspaceId });
  const runBatch = useMutation(api.strategies.runBatch);
  const load = useMutation(api.ingest.loadSnapshot);
  const cancel = useMutation(api.ingest.cancel);
  const star = useMutation(api.organizations.setShortlisted);
  const research = useMutation(api.research.start);
  const { busy, run, feedback } = useTask();
  const { get, set } = useUrlState();
  const [edit, setEdit] = useState<StrategyDraft | null>(null);
  const [choosing, setChoosing] = useState(false);
  if (!runs || !orgs || !strategies) return <Loading what="discovery" />;

  const byId = new Map(orgs.map((o) => [o._id, o]));
  const asked = runs.find((r) => r._id === get("run") && r.kind === "batch");
  const strategy =
    strategies.find((s) => s._id === (asked?.strategyId ?? get("strategy"))) ?? strategies[0];
  const batches = runs.filter((r) => r.kind === "batch" && r.strategyId === strategy?._id);
  const batch = asked ?? batches[0];
  const ingest = runs.find((r) => r.kind !== "batch");
  return (
    <>
      <PageHeader
        title="Discover"
        sub="Choose the kind of customer you want. The studio picks the closest matches from the directory."
        actions={
          orgs.length ? (
            <button type="button" className="btn" onClick={() => setChoosing(true)}>
              <Plus size={15} aria-hidden /> New strategy
            </button>
          ) : null
        }
      />
      {feedback}
      {ingest?.status === "running" ? (
        <div className="stack">
          <IndeterminateBar />
          <div className="row">
            <span className="num" role="status">
              Loading organizations: {ingest.done} of {ingest.total}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                run("cancel", () => cancel({ workspaceId, runId: ingest._id }), "Loading cancelled")
              }
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {ingest?.errors.length ? (
        <Notice tone="error" title="Some records could not be loaded">
          <ul>
            {ingest.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {!orgs.length ? (
        ingest?.status === "running" ? null : (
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
        )
      ) : !strategy ? (
        <EmptyState title="No strategies yet">
          Create one with New strategy. You can start from a template.
        </EmptyState>
      ) : (
        <>
          <ul className="picker" aria-label="Strategies">
            {strategies.map((s) => (
              <li key={s._id}>
                <button
                  type="button"
                  aria-pressed={s._id === strategy._id}
                  onClick={() => set({ strategy: s._id, run: null })}
                >
                  <strong>{s.name}</strong>
                  <span className="num">
                    {s.eligible} of {s.considered} match
                  </span>
                  <span className="meter" aria-hidden="true">
                    <span
                      style={{ width: `${s.considered ? (100 * s.eligible) / s.considered : 0}%` }}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Section
            id="result"
            title={strategy.name}
            action={
              <div className="row">
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    setEdit({
                      strategyId: strategy._id,
                      name: strategy.name,
                      description: strategy.description,
                      config: strategy.config,
                    })
                  }
                >
                  <Pencil size={14} aria-hidden /> Edit
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy !== null || !strategy.eligible}
                  onClick={() =>
                    run("batch", async () => {
                      await runBatch({ workspaceId, strategyId: strategy._id });
                      set({ strategy: strategy._id, run: null });
                    })
                  }
                >
                  <Radar size={15} aria-hidden />{" "}
                  {busy === "batch" ? "Running…" : "Discover next batch"}
                </button>
              </div>
            }
          >
            <p className="muted lead">{strategy.description}</p>
            {!batch ? (
              <EmptyState title="No batch yet">
                Run one to see the {Math.min(strategy.config.batchSize, strategy.eligible)}{" "}
                strongest matches. It uses stored evidence and costs nothing.
              </EmptyState>
            ) : batch.picks.length ? (
              <div className="tbl-wrap">
                <table className="tbl org-tbl">
                  <thead>
                    <tr>
                      <th>
                        <span className="sr-only">Shortlist</span>
                      </th>
                      <th>Organization</th>
                      <th>Fit for this strategy</th>
                      <th>
                        <span className="sr-only">Research</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {batch.picks.map((p) => {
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
                            <OrgLink id={o._id} name={o.name} />
                            <span className="sub">
                              {label(o.orgType)}
                              {o.country ? ` · ${o.country}` : ""}
                              {p.reason === "exploration" ? "" : " · Shown before"}
                            </span>
                            <DispositionBadge value={o.disposition} />
                          </td>
                          <td>
                            <Fit fit={p.observedFit} coverage={p.coverage} />
                          </td>
                          <td className="end">
                            {o.researchStatus === "completed" ? (
                              <span className="muted">Researched</span>
                            ) : o.researchStatus === "running" ? (
                              <StatusBadge status="running" />
                            ) : (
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
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No organizations matched">
                Edit the strategy to allow more, then run it again.
              </EmptyState>
            )}
            {batch ? (
              <details className="more">
                <summary>Who was left out, and earlier batches</summary>
                <div className="grid-2">
                  <dl className="counts">
                    {batch.exclusions.map((x) => (
                      <div key={x.reason}>
                        <dt>{x.reason}</dt>
                        <dd className="num">{x.count}</dd>
                      </div>
                    ))}
                  </dl>
                  <ul className="plain-list">
                    {batches.map((r) => (
                      <li key={r._id}>
                        <button
                          type="button"
                          className="list-btn"
                          aria-current={r._id === batch._id ? "true" : undefined}
                          onClick={() => set({ run: r._id })}
                        >
                          {formatTimestamp(r.startedAt)}
                          <span className="sub">{r.picks.length} organizations</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            ) : null}
          </Section>
        </>
      )}
      <Drawer open={choosing} onClose={() => setChoosing(false)} title="Start from">
        <ul className="choices">
          {[...STRATEGY_TEMPLATES, BLANK].map((t) => (
            <li key={t.key}>
              <button
                type="button"
                onClick={() => {
                  setChoosing(false);
                  setEdit({
                    strategyId: null,
                    name: t.name,
                    description: t.description,
                    config: t.config,
                  });
                }}
              >
                <strong>{t.name || "Blank strategy"}</strong>
                <span>{t.description || "No criteria. Everyone matches until you add some."}</span>
              </button>
            </li>
          ))}
        </ul>
      </Drawer>
      <Drawer
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={edit?.strategyId ? "Edit strategy" : "New strategy"}
      >
        {edit ? (
          <StrategyEditor
            key={edit.strategyId ?? edit.name}
            initial={edit}
            onClose={() => setEdit(null)}
            onSaved={(id) => {
              setEdit(null);
              set({ strategy: id, run: null });
            }}
          />
        ) : null}
      </Drawer>
    </>
  );
}
