"use client";

import { useMutation, useQuery } from "convex/react";
import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { api } from "../../../convex/_generated/api";
import { PageHeader } from "../../_components/kit";
import { OrgTable } from "../../_components/OrgTable";
import { Loading, useTask } from "../../_components/studio";
import { EmptyState } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";

export default function ShortlistPage() {
  const { workspaceId } = useWorkspace();
  const rows = useQuery(api.organizations.list, { workspaceId })?.filter((o) => o.shortlisted);
  const start = useMutation(api.research.start);
  const { busy, run, feedback } = useTask();
  const todo = (rows ?? [])
    .filter((o) => o.researchStatus !== "completed" && o.researchStatus !== "running")
    .slice(0, 10);
  return (
    <>
      <PageHeader
        title="Shortlist"
        sub="Organizations a person chose to look at more closely."
        actions={
          todo.length ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() =>
                run(
                  "research",
                  async () => {
                    for (const o of todo)
                      await start({
                        workspaceId,
                        organizationId: o._id,
                        fresh: true,
                        mode: "rules",
                      });
                  },
                  `Research started for ${todo.length}`,
                )
              }
            >
              <FlaskConical size={15} aria-hidden />{" "}
              {busy ? "Starting…" : `Research ${todo.length} not yet researched`}
            </button>
          ) : null
        }
      />
      {feedback}
      {rows ? (
        <OrgTable
          rows={rows}
          fileName="axon-shortlist.csv"
          empty={
            <EmptyState
              title="Nothing shortlisted yet"
              action={
                <Link className="btn btn-primary" href="/discovery">
                  Run a discovery batch
                </Link>
              }
            >
              Star an organization in the directory or in a discovery batch to add it here.
            </EmptyState>
          }
        />
      ) : (
        <Loading what="shortlist" />
      )}
    </>
  );
}
