"use client";

import { useQuery } from "convex/react";
import { Download } from "lucide-react";
import Link from "next/link";
import { api } from "../../../convex/_generated/api";
import { CAPABILITIES } from "../../../domain/capabilities";
import { human } from "../../../domain/stages";
import { PageHeader } from "../../_components/kit";
import { DOC_LABEL } from "../../_components/Opportunity";
import {
  DispositionBadge,
  Loading,
  OrgLink,
  Select,
  StatusBadge,
  useUrlState,
} from "../../_components/studio";
import { Badge, EmptyState } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";
import { download, toCsv } from "../../_lib/csv";

export default function OpportunitiesPage() {
  const { workspaceId } = useWorkspace();
  const all = useQuery(api.outreach.opportunities, { workspaceId });
  const { get, set } = useUrlState();
  const cap = get("capability");
  const review = get("review");
  const name = (k: string) => CAPABILITIES.find((c) => c.key === k)?.name ?? k;
  const rows = (all ?? [])
    .filter(
      (o) =>
        (!cap || o.capabilityKey === cap) &&
        (review ? o.review === review : o.review !== "dismissed"),
    )
    .sort((a, b) => b.score - a.score || a.orgName.localeCompare(b.orgName));
  const caps = [...new Set((all ?? []).map((o) => o.capabilityKey))]
    .map((value) => ({ value, label: name(value) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <>
      <PageHeader
        title="Axon opportunities"
        sub="Observed workflows matched to documented Axon capabilities. Each one is a hypothesis to test in discovery, not a confirmed need."
      />
      {!all ? (
        <Loading what="opportunities" />
      ) : !all.length ? (
        <EmptyState
          title="No opportunities yet"
          action={
            <Link className="btn btn-primary" href="/research">
              Run research
            </Link>
          }
        >
          Opportunities come from research on an organization.
        </EmptyState>
      ) : (
        <>
          <div className="filter-bar">
            <Select
              name="Capability"
              all="All capabilities"
              value={cap}
              onChange={(v) => set({ capability: v })}
              options={caps}
            />
            <Select
              name="Review"
              all="Open and accepted"
              value={review}
              onChange={(v) => set({ review: v })}
              options={["hypothesis", "accepted", "dismissed"].map((v) => ({
                value: v,
                label: human(v),
              }))}
            />
            <span className="sub push" role="status">
              {rows.length} opportunities at {new Set(rows.map((r) => r.organizationId)).size}{" "}
              organizations
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!rows.length}
              onClick={() =>
                download(
                  "axon-opportunities.csv",
                  toCsv(
                    [
                      "Organization",
                      "Opportunity",
                      "Capability",
                      "Match score",
                      "Documentation",
                      "Hypothesis",
                      "Observed evidence",
                      "Unknowns",
                      "Review",
                    ],
                    rows.map((o) => [
                      o.orgName,
                      o.title,
                      name(o.capabilityKey),
                      o.score,
                      o.documentation,
                      o.problem,
                      o.observed.map((x) => x.statement).join(" | "),
                      o.unknowns.join(" | "),
                      o.review,
                    ]),
                  ),
                )
              }
            >
              <Download size={14} aria-hidden /> Export CSV
            </button>
          </div>
          {rows.length ? (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Organization</th>
                    <th>Opportunity</th>
                    <th>Strongest observation</th>
                    <th>Match</th>
                    <th>Capability</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => (
                    <tr key={o._id}>
                      <td>
                        <OrgLink id={o.organizationId} name={o.orgName} tab="opportunities" />
                        <DispositionBadge value={o.disposition} />
                      </td>
                      <td>{o.title}</td>
                      <td className="quote">{o.observed[0]?.excerpt}</td>
                      <td className="num">{Math.round(o.score)}</td>
                      <td>
                        <Badge tone={o.documentation === "documented" ? "success" : "warning"}>
                          {DOC_LABEL[o.documentation] ?? o.documentation}
                        </Badge>
                      </td>
                      <td>
                        <StatusBadge status={o.review} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No opportunities match">Clear a filter to see more.</EmptyState>
          )}
        </>
      )}
    </>
  );
}
