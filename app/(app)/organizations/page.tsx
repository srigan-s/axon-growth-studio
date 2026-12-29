"use client";

import { useMutation, useQuery } from "convex/react";
import { FlaskConical, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { ORG_TYPES } from "../../../domain/taxonomy";
import { MetricNote } from "../../_components/explain";
import { HiringView, useJobs } from "../../_components/Jobs";
import { Drawer, PageHeader } from "../../_components/kit";
import { OrgTable } from "../../_components/OrgTable";
import { Pipeline } from "../../_components/Pipeline";
import { Loading, orgHref, Segments, Select, useTask, useUrlState } from "../../_components/studio";
import { EmptyState } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";

function AddOrganization({ onClose }: { onClose: () => void }) {
  const { workspaceId } = useWorkspace();
  const add = useMutation(api.organizations.add);
  const router = useRouter();
  const { busy, run, feedback } = useTask();
  const [type, setType] = useState("biotech");
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const id = await run("add", () =>
          add({
            workspaceId,
            name: String(f.get("name")),
            website: String(f.get("website")),
            orgType: type,
          }),
        );
        if (id) router.push(orgHref(id));
      }}
    >
      {feedback}
      <label className="field">
        <span>Name</span>
        <input name="name" required maxLength={160} />
      </label>
      <label className="field">
        <span>Official website</span>
        <input name="website" type="url" placeholder="https://" />
      </label>
      <Select
        name="Type"
        value={type}
        onChange={setType}
        options={Object.entries(ORG_TYPES).map(([value, label]) => ({ value, label }))}
      />
      <p className="muted small">
        The record starts with no evidence and no score. Research will look for public sources.
      </p>
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={busy !== null}>
          {busy ? "Adding…" : "Add organization"}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function OrganizationsPage() {
  const { workspaceId } = useWorkspace();
  const all = useQuery(api.organizations.list, { workspaceId });
  const start = useMutation(api.research.start);
  const { busy, run, feedback } = useTask();
  const { data: jobs } = useJobs();
  const { get, set } = useUrlState();
  const [adding, setAdding] = useState(false);
  const starred = (all ?? []).filter((o) => o.shortlisted);
  // Untouched directory records are not being worked on, so they stay out of the pipeline.
  const deals = (all ?? []).filter((o) => o.stage !== "discovered" || o.shortlisted);
  const view =
    (["shortlist", "pipeline", "hiring"] as const).find((v) => v === get("view")) ?? "all";
  const todo = starred
    .filter((o) => o.researchStatus !== "completed" && o.researchStatus !== "running")
    .slice(0, 10);
  return (
    <>
      <PageHeader
        title="Organizations"
        sub="Companies and labs doing preclinical discovery, with what public sources say about them."
        actions={
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            <Plus size={15} aria-hidden /> Add organization
          </button>
        }
      />
      {feedback}
      {all ? (
        <>
          <div className="view-bar">
            <Segments
              label="View"
              value={view}
              onChange={(v) => set({ view: v === "all" ? null : v, page: null })}
              options={[
                { value: "all", label: "All", count: all.length },
                { value: "shortlist", label: "Shortlist", count: starred.length },
                { value: "pipeline", label: "Pipeline", count: deals.length },
                {
                  value: "hiring",
                  label: "Hiring",
                  ...(jobs?.boards.length
                    ? { count: jobs.boards.filter((b) => b.core).length }
                    : {}),
                },
              ]}
            />
            {view === "shortlist" && todo.length ? (
              <button
                type="button"
                className="btn btn-primary push"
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
            ) : null}
          </div>
          {view === "hiring" ? null : <MetricNote of={["fit", "coverage", "ranking"]} />}
          {view === "pipeline" ? (
            <Pipeline rows={deals} />
          ) : view === "hiring" ? (
            <HiringView orgs={all} />
          ) : (
            <OrgTable
              rows={view === "shortlist" ? starred : all}
              fileName={view === "shortlist" ? "axon-shortlist.csv" : "axon-organizations.csv"}
              empty={
                <EmptyState
                  title={
                    view === "shortlist" ? "Nothing shortlisted yet" : "The directory is empty"
                  }
                  action={
                    <Link className="btn btn-primary" href="/discovery">
                      {view === "shortlist" ? "Find organizations" : "Go to Discover"}
                    </Link>
                  }
                >
                  {view === "shortlist"
                    ? "Star an organization to add it here."
                    : "Load the public snapshot to begin."}
                </EmptyState>
              }
            />
          )}
        </>
      ) : (
        <Loading what="organizations" />
      )}
      <Drawer open={adding} onClose={() => setAdding(false)} title="Add organization">
        <AddOrganization onClose={() => setAdding(false)} />
      </Drawer>
    </>
  );
}
