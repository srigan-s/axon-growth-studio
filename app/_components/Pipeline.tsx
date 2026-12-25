"use client";

import { useMutation } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { human, STAGES, type Stage } from "../../domain/stages";
import { formatDate } from "../_lib/format";
import { Drawer } from "./kit";
import type { OrgRow } from "./OrgTable";
import { Fit, OrgLink, useTask } from "./studio";
import { Tracking } from "./Tracking";
import { EmptyState } from "./ui";
import { useWorkspace } from "./Workspace";

/** Organizations being worked on, furthest along first. A person makes every stage change here. */
export function Pipeline({ rows }: { rows: OrgRow[] }) {
  const { workspaceId } = useWorkspace();
  const move = useMutation(api.organizations.setStage);
  const { run, feedback } = useTask();
  const [open, setOpen] = useState<Id<"organizations"> | null>(null);
  const editing = rows.find((o) => o._id === open);
  if (!rows.length)
    return (
      <EmptyState
        title="The pipeline is empty"
        action={
          <Link className="btn btn-primary" href="/discovery">
            Find organizations
          </Link>
        }
      >
        Shortlist or research an organization to start tracking it.
      </EmptyState>
    );
  return (
    <>
      {feedback}
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Organization</th>
              <th>Fit</th>
              <th>Stage</th>
              <th>Next action</th>
              <th>Owner</th>
              <th>
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {[...rows]
              .sort(
                (a, b) =>
                  STAGES.indexOf(b.stage) - STAGES.indexOf(a.stage) || a.name.localeCompare(b.name),
              )
              .map((o) => (
                <tr key={o._id}>
                  <td>
                    <OrgLink id={o._id} name={o.name} />
                  </td>
                  <td>
                    <Fit fit={o.observedFit} coverage={o.coverage} />
                  </td>
                  <td>
                    <select
                      aria-label={`Stage of ${o.name}`}
                      value={o.stage}
                      onChange={(e) => {
                        const stage = e.target.value as Stage;
                        void run(
                          o._id,
                          () => move({ workspaceId, organizationId: o._id, stage, note: null }),
                          `${o.name} moved to ${human(stage).toLowerCase()}`,
                        );
                      }}
                    >
                      {STAGES.map((s) => (
                        <option key={s} value={s}>
                          {human(s)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {o.nextAction ?? <span className="muted">None</span>}
                    {o.followUpDate ? (
                      <span className="sub">By {formatDate(o.followUpDate)}</span>
                    ) : null}
                  </td>
                  <td>{o.owner ?? <span className="muted">None</span>}</td>
                  <td className="end">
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
      <Drawer
        open={Boolean(editing)}
        onClose={() => setOpen(null)}
        title={editing?.name ?? "Tracking"}
      >
        {editing ? <Tracking key={editing._id} org={editing} /> : null}
      </Drawer>
    </>
  );
}
