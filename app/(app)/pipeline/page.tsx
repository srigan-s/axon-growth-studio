"use client";

import { useMutation, useQuery } from "convex/react";
import { Download } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { human, STAGES, type Stage } from "../../../domain/stages";
import { Drawer, PageHeader } from "../../_components/kit";
import { exportOrgs, type OrgRow } from "../../_components/OrgTable";
import {
  Fit,
  Loading,
  label,
  OrgLink,
  Segments,
  useTask,
  useUrlState,
} from "../../_components/studio";
import { Tracking } from "../../_components/Tracking";
import { EmptyState } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";
import { formatDate } from "../../_lib/format";

export default function PipelinePage() {
  const { workspaceId } = useWorkspace();
  const all = useQuery(api.organizations.list, { workspaceId });
  const move = useMutation(api.organizations.setStage);
  const { run, feedback } = useTask();
  const { get, set } = useUrlState();
  const [open, setOpen] = useState<Id<"organizations"> | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  if (!all) return <Loading what="pipeline" />;
  // Untouched directory records are not deals, so they stay out of the board.
  const rows = all.filter((o) => o.stage !== "discovered" || o.shortlisted);
  const view = get("view") === "table" ? "table" : "board";
  const editing = rows.find((o) => o._id === open);
  const set_ = (o: OrgRow, stage: Stage) => {
    if (o.stage !== stage)
      void run(
        o._id,
        () => move({ workspaceId, organizationId: o._id, stage, note: null }),
        `${o.name} moved to ${human(stage).toLowerCase()}`,
      );
  };
  const mover = (o: OrgRow) => (
    <select
      aria-label={`Stage of ${o.name}`}
      value={o.stage}
      onChange={(e) => set_(o, e.target.value as Stage)}
    >
      {STAGES.map((s) => (
        <option key={s} value={s}>
          {human(s)}
        </option>
      ))}
    </select>
  );
  return (
    <>
      <PageHeader
        title="Pipeline"
        sub="Research moves an organization up to research completed. A person makes every move after that."
        actions={
          <>
            <Segments
              label="View"
              value={view}
              onChange={(v) => set({ view: v })}
              options={[
                { value: "board", label: "Board" },
                { value: "table", label: "Table" },
              ]}
            />
            <button
              type="button"
              className="btn"
              disabled={!rows.length}
              onClick={() => exportOrgs(rows, "axon-pipeline.csv")}
            >
              <Download size={14} aria-hidden /> Export CSV
            </button>
          </>
        }
      />
      {feedback}
      {!rows.length ? (
        <EmptyState
          title="The pipeline is empty"
          action={
            <Link className="btn btn-primary" href="/discovery">
              Go to Discovery
            </Link>
          }
        >
          Shortlist an organization to start tracking it.
        </EmptyState>
      ) : view === "board" ? (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard
        <section className="board" aria-label="Pipeline board" tabIndex={0}>
          {STAGES.filter((s) => s !== "discovered" || rows.some((o) => o.stage === s)).map((s) => {
            const cards = rows.filter((o) => o.stage === s);
            return (
              // biome-ignore lint/a11y/noStaticElementInteractions: dragging is a shortcut; each card also has a stage menu
              <div
                key={s}
                className={`lane${over === s ? " lane-over" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(s);
                }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => {
                  setOver(null);
                  const o = rows.find((r) => r._id === e.dataTransfer.getData("text/plain"));
                  if (o) set_(o, s);
                }}
              >
                <h2>
                  {human(s)} <span className="num">{cards.length}</span>
                </h2>
                <ul>
                  {cards.map((o) => (
                    <li
                      key={o._id}
                      className="deal"
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", o._id)}
                    >
                      <OrgLink id={o._id} name={o.name} />
                      <span className="sub">{label(o.orgType)}</span>
                      <Fit fit={o.observedFit} coverage={o.coverage} />
                      {o.nextAction ? (
                        <p>
                          {o.nextAction}
                          {o.followUpDate ? `, ${formatDate(o.followUpDate)}` : ""}
                        </p>
                      ) : null}
                      {mover(o)}
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => setOpen(o._id)}
                      >
                        Owner and next step
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      ) : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Organization</th>
                <th>Stage</th>
                <th>Fit</th>
                <th>Owner</th>
                <th>Next action</th>
                <th>Follow-up</th>
                <th>
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...rows]
                .sort(
                  (a, b) =>
                    STAGES.indexOf(b.stage) - STAGES.indexOf(a.stage) ||
                    a.name.localeCompare(b.name),
                )
                .map((o) => (
                  <tr key={o._id}>
                    <td>
                      <OrgLink id={o._id} name={o.name} />
                    </td>
                    <td>{mover(o)}</td>
                    <td>
                      <Fit fit={o.observedFit} coverage={o.coverage} />
                    </td>
                    <td>{o.owner ?? "None"}</td>
                    <td>{o.nextAction ?? "None"}</td>
                    <td>{o.followUpDate ? formatDate(o.followUpDate) : "None"}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm"
                        aria-label={`Edit tracking for ${o.name}`}
                        onClick={() => setOpen(o._id)}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      <Drawer
        open={Boolean(editing)}
        onClose={() => setOpen(null)}
        title={editing?.name ?? "Tracking"}
      >
        {editing ? <Tracking key={`${editing._id}${editing.stage}`} org={editing} /> : null}
      </Drawer>
    </>
  );
}
