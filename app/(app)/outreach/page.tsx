"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "../../../convex/_generated/api";
import { human } from "../../../domain/stages";
import { DraftCard } from "../../_components/DraftCard";
import { PageHeader } from "../../_components/kit";
import { Loading, orgHref, Segments, useUrlState } from "../../_components/studio";
import { EmptyState, Notice } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";

const STATUSES = ["pending_review", "draft", "approved", "exported", "rejected"] as const;

export default function OutreachPage() {
  const { workspaceId } = useWorkspace();
  const all = useQuery(api.outreach.list, { workspaceId });
  const { get, set } = useUrlState();
  if (!all) return <Loading what="outreach" />;
  const count = (s: string) => all.filter((d) => d.status === s).length;
  const status = STATUSES.find((s) => s === get("status")) ?? STATUSES.find(count) ?? "draft";
  const rows = all.filter((d) => d.status === status);
  return (
    <>
      <PageHeader
        title="Outreach"
        sub="Every message starts from a cited observation and waits for a person's approval."
      />
      <Notice
        compact
        title="This app never sends messages. Approved text is copied or downloaded, and you send it from your own account."
      />
      {all.length ? (
        <>
          <Segments
            label="Draft status"
            value={status}
            onChange={(s) => set({ status: s })}
            options={STATUSES.map((s) => ({ value: s, label: human(s), count: count(s) }))}
          />
          <h2 className="sr-only">Drafts</h2>
          <div className="stack">
            {rows.length ? (
              rows.map((d) => (
                <div key={d._id} className="draft-wrap">
                  <Link className="sub" href={orgHref(d.organizationId, "outreach")}>
                    Open {d.orgName}
                  </Link>
                  <DraftCard draft={d} orgName={d.orgName} />
                </div>
              ))
            ) : (
              <EmptyState title={`Nothing ${human(status).toLowerCase()}`}>
                Choose another status above.
              </EmptyState>
            )}
          </div>
        </>
      ) : (
        <EmptyState
          title="No drafts yet"
          action={
            <Link className="btn btn-primary" href="/research">
              Run research
            </Link>
          }
        >
          Research writes an introduction when an organization is a reasonable fit.
        </EmptyState>
      )}
    </>
  );
}
