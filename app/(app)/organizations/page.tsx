"use client";

import { useMutation, useQuery } from "convex/react";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { ORG_TYPES } from "../../../domain/taxonomy";
import { Drawer, PageHeader } from "../../_components/kit";
import { OrgTable } from "../../_components/OrgTable";
import { Loading, orgHref, Select, useTask } from "../../_components/studio";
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
  const rows = useQuery(api.organizations.list, { workspaceId });
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader
        title="Organizations"
        sub="Companies and laboratories doing preclinical discovery work, with what public sources say about it."
        actions={
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            <Plus size={15} aria-hidden /> Add organization
          </button>
        }
      />
      {rows ? (
        <OrgTable
          rows={rows}
          fileName="axon-organizations.csv"
          empty={
            <EmptyState
              title="The directory is empty"
              action={
                <Link className="btn btn-primary" href="/discovery">
                  Go to Discovery
                </Link>
              }
            >
              Load the public snapshot to begin.
            </EmptyState>
          }
        />
      ) : (
        <Loading what="organizations" />
      )}
      <Drawer open={adding} onClose={() => setAdding(false)} title="Add organization">
        <AddOrganization onClose={() => setAdding(false)} />
      </Drawer>
    </>
  );
}
