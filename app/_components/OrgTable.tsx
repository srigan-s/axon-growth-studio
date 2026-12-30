"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Download, Search, SlidersHorizontal } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import { HIRING, type Hiring, hiringOf, UNREAD, type Unread } from "../../domain/jobs";
import { human, STAGES } from "../../domain/stages";
import { ORG_TYPES, THERAPEUTIC_AREAS, WORKFLOWS } from "../../domain/taxonomy";
import { download, toCsv } from "../_lib/csv";
import { formatInt } from "../_lib/format";
import { type Board, HiringTag, useJobs } from "./Jobs";
import {
  Chips,
  DispositionBadge,
  Fit,
  label,
  OrgLink,
  Select,
  StarButton,
  StatusBadge,
  useTask,
  useUrlState,
} from "./studio";
import { EmptyState } from "./ui";
import { useWorkspace } from "./Workspace";

export type OrgRow = FunctionReturnType<typeof api.organizations.list>[number];
const PAGE = 25;
const opts = (xs: { key: string; label: string }[]) =>
  xs.map((x) => ({ value: x.key, label: x.label }));
const SORTS = [
  { value: "", label: "Best ranked" },
  { value: "fit", label: "Observed fit" },
  { value: "coverage", label: "Evidence coverage" },
  { value: "works", label: "Relevant publications" },
  { value: "name", label: "Name" },
  { value: "updated", label: "Recently updated" },
  { value: "jobs", label: "Most computational jobs" },
];

const wordsOf = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
/** Whether every word typed starts a word of the organization's own name. */
const isNamed = (name: string, q: string) => {
  const own = wordsOf(name);
  return wordsOf(q).every((w) => own.some((x) => x.startsWith(w)));
};

/** Blank counts mean unknown. The board column says why. */
const jobColumns = (b?: Board) =>
  b?.status === "read"
    ? [b.core, b.related, b.partial ? "Read, may not list every job" : "Read", b.url]
    : [null, null, b ? (UNREAD[b.why as Unread] ?? "Couldn't be read") : "Not checked", b?.url];

function exportOrgs(rows: OrgRow[], name: string, boards: Map<string, Board>) {
  download(
    name,
    toCsv(
      [
        "Name",
        "Type",
        "Relationship",
        "Website",
        "City",
        "Country",
        "Research focus",
        "Therapeutic areas",
        "Modalities",
        "Tools",
        "Trial phases",
        "Relevant publications",
        "Sources",
        "Observed fit",
        "Evidence coverage %",
        "Ranking score",
        "Matched capabilities",
        "Stage",
        "Research",
        "Shortlisted",
        "Owner",
        "Next action",
        "Follow-up date",
        "Updated",
        "Computational jobs open",
        "Related jobs open",
        "Job board",
        "Careers page",
      ],
      rows.map((o) => [
        o.name,
        label(o.orgType),
        human(o.disposition),
        o.website,
        o.city,
        o.country,
        ...[o.focus, o.therapeuticAreas, o.modalities, o.tools].map((k) => k.map(label).join("; ")),
        o.stages.join("; "),
        o.topicWorks,
        o.sourceCount,
        o.observedFit,
        o.coverage,
        o.rankingScore,
        o.matchCount,
        human(o.stage),
        human(o.researchStatus),
        o.shortlisted ? "yes" : "no",
        o.owner,
        o.nextAction,
        o.followUpDate,
        new Date(o.updatedAt).toISOString().slice(0, 10),
        ...jobColumns(boards.get(o._id)),
      ]),
    ),
  );
}

export function OrgTable({
  rows,
  fileName,
  empty,
}: {
  rows: OrgRow[];
  fileName: string;
  empty: ReactNode;
}) {
  const { workspaceId } = useWorkspace();
  const star = useMutation(api.organizations.setShortlisted);
  const { run, feedback } = useTask();
  const { byOrg } = useJobs();
  const { get, set } = useUrlState();
  const filter = (patch: Record<string, string | null>) => set({ page: null, ...patch });
  const [q, type, focus, area, country, disposition, stage, hiring, sort] = [
    "q",
    "type",
    "focus",
    "area",
    "country",
    "rel",
    "stage",
    "hiring",
    "sort",
  ].map(get) as [string, string, string, string, string, string, string, string, string];
  const extra = [focus, area, country, disposition, stage, hiring].filter(Boolean).length;
  const [more, setMore] = useState(extra > 0);
  const countries = useMemo(
    () =>
      [...new Set(rows.flatMap((o) => o.country ?? []))]
        .sort()
        .map((c) => ({ value: c, label: c })),
    [rows],
  );
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = (o: OrgRow) =>
      [
        o.name,
        o.city,
        o.country,
        o.domain,
        ...[...o.focus, ...o.tools, ...o.modalities, ...o.therapeuticAreas].map(label),
      ]
        .join(" ")
        .toLowerCase();
    const n = (x: number | null) => x ?? -1;
    const by: Record<string, (a: OrgRow, b: OrgRow) => number> = {
      "": (a, b) =>
        Number(isNamed(b.name, q)) - Number(isNamed(a.name, q)) ||
        n(b.rankingScore) - n(a.rankingScore),
      fit: (a, b) => n(b.observedFit) - n(a.observedFit),
      coverage: (a, b) => b.coverage - a.coverage,
      works: (a, b) => n(b.topicWorks) - n(a.topicWorks),
      name: () => 0,
      updated: (a, b) => b.updatedAt - a.updatedAt,
      jobs: (a, b) => (byOrg.get(b._id)?.core ?? 0) - (byOrg.get(a._id)?.core ?? 0),
    };
    return rows
      .filter(
        (o) =>
          (!type || o.orgType === type) &&
          (!focus || o.focus.includes(focus)) &&
          (!area || o.therapeuticAreas.includes(area)) &&
          (!country || o.country === country) &&
          (!disposition || o.disposition === disposition) &&
          (!stage || o.stage === stage) &&
          (!hiring || hiringOf(byOrg.get(o._id)) === hiring) &&
          words.every((w) => hay(o).includes(w)),
      )
      .sort((a, b) => (by[sort] ?? by[""])?.(a, b) || a.name.localeCompare(b.name));
  }, [rows, byOrg, q, type, focus, area, country, disposition, stage, hiring, sort]);

  if (!rows.length) return <>{empty}</>;
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number(get("page")) || 1));
  const filtered = Boolean(q || type || extra);
  return (
    <>
      {feedback}
      <search className="filter-bar">
        <label className="field grow">
          <span>Search</span>
          <span className="search-box">
            <Search size={15} aria-hidden />
            <input
              type="search"
              value={q}
              placeholder="Name, place, tool or research area"
              onChange={(e) => filter({ q: e.target.value })}
            />
          </span>
        </label>
        <Select
          name="Type"
          all="All types"
          value={type}
          onChange={(v) => filter({ type: v })}
          options={Object.entries(ORG_TYPES).map(([value, l]) => ({ value, label: l }))}
        />
        <Select name="Sort by" value={sort} onChange={(v) => filter({ sort: v })} options={SORTS} />
        <button
          type="button"
          className="btn"
          aria-expanded={more}
          onClick={() => setMore((x) => !x)}
        >
          <SlidersHorizontal size={14} aria-hidden /> More filters
          {extra ? <span className="seg-count num">{extra}</span> : null}
        </button>
        {more ? (
          <div className="more-filters">
            <Select
              name="Research focus"
              all="Any focus"
              value={focus}
              onChange={(v) => filter({ focus: v })}
              options={opts(WORKFLOWS)}
            />
            <Select
              name="Therapeutic area"
              all="Any area"
              value={area}
              onChange={(v) => filter({ area: v })}
              options={opts(THERAPEUTIC_AREAS)}
            />
            <Select
              name="Country"
              all="Any country"
              value={country}
              onChange={(v) => filter({ country: v })}
              options={countries}
            />
            <Select
              name="Relationship"
              all="Any"
              value={disposition}
              onChange={(v) => filter({ rel: v })}
              options={[
                "prospect",
                "potential_competitor",
                "existing_association",
                "out_of_scope",
              ].map((v) => ({ value: v, label: human(v) }))}
            />
            <Select
              name="Stage"
              all="Any stage"
              value={stage}
              onChange={(v) => filter({ stage: v })}
              options={STAGES.map((v) => ({ value: v, label: human(v) }))}
            />
            <Select
              name="Job openings"
              all="Any"
              value={hiring}
              onChange={(v) => filter({ hiring: v })}
              options={(Object.keys(HIRING) as Hiring[]).map((v) => ({
                value: v,
                label: HIRING[v],
              }))}
            />
          </div>
        ) : null}
      </search>
      <div className="result-bar">
        <span role="status">
          {formatInt(shown.length)} of {formatInt(rows.length)} organizations
        </span>
        {filtered ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              filter({
                q: null,
                type: null,
                focus: null,
                area: null,
                country: null,
                rel: null,
                stage: null,
                hiring: null,
              })
            }
          >
            Clear filters
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-sm push"
          disabled={!shown.length}
          onClick={() => exportOrgs(shown, fileName, byOrg)}
        >
          <Download size={14} aria-hidden /> Export CSV
        </button>
      </div>
      {shown.length ? (
        <div className="tbl-wrap">
          <table className="tbl org-tbl">
            <thead>
              <tr>
                <th>
                  <span className="sr-only">Shortlist</span>
                </th>
                <th>Organization</th>
                <th>Research focus</th>
                <th>Fit</th>
                <th>Stage</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice((page - 1) * PAGE, page * PAGE).map((o) => (
                <tr key={o._id}>
                  <td>
                    <StarButton
                      on={o.shortlisted}
                      name={o.name}
                      onClick={() =>
                        run(o._id, () =>
                          star({ workspaceId, organizationId: o._id, shortlisted: !o.shortlisted }),
                        )
                      }
                    />
                  </td>
                  <td>
                    <OrgLink id={o._id} name={o.name} />
                    <span className="sub">
                      {label(o.orgType)}
                      {o.city || o.country
                        ? ` · ${[o.city, o.country].filter(Boolean).join(", ")}`
                        : ""}
                    </span>
                    <DispositionBadge value={o.disposition} />
                    <HiringTag id={o._id} board={byOrg.get(o._id)} />
                  </td>
                  <td>
                    <Chips keys={o.focus} max={2} />
                  </td>
                  <td>
                    <Fit fit={o.observedFit} coverage={o.coverage} />
                  </td>
                  <td>
                    {human(o.stage)}
                    {o.researchStatus === "running" || o.researchStatus === "failed" ? (
                      <StatusBadge status={o.researchStatus} />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No organizations match">
          Remove a filter or search for something broader.
        </EmptyState>
      )}
      {pages > 1 ? (
        <nav className="pager" aria-label="Pages">
          <button
            type="button"
            className="btn btn-sm"
            disabled={page === 1}
            onClick={() => set({ page: String(page - 1) })}
          >
            Previous
          </button>
          <span className="num">
            Page {page} of {pages}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={page === pages}
            onClick={() => set({ page: String(page + 1) })}
          >
            Next
          </button>
        </nav>
      ) : null}
    </>
  );
}
