"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { BriefcaseBusiness, Download, Search } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  HIRING,
  type Hiring,
  hiringNote,
  hiringOf,
  isNew,
  JOB_TOOLS,
  namedTools,
} from "../../domain/jobs";
import { human } from "../../domain/stages";
import { ORG_TYPES } from "../../domain/taxonomy";
import { download, toCsv } from "../_lib/csv";
import { formatDate, formatInt, formatTimestamp } from "../_lib/format";
import { hexagon } from "../_lib/hex";
import { Meter, Section } from "./kit";
import type { OrgRow } from "./OrgTable";
import {
  DispositionBadge,
  External,
  Loading,
  OrgLink,
  orgHref,
  Segments,
  Select,
  useTask,
  useUrlState,
} from "./studio";
import { Badge, EmptyState, Notice } from "./ui";
import { useWorkspace } from "./Workspace";

type Jobs = FunctionReturnType<typeof api.jobs.list>;
export type Board = Jobs["boards"][number];
type Post = Jobs["posts"][number];

const TOOL = new Map(JOB_TOOLS.map((t) => [t.key, t]));
const sentence = new Intl.ListFormat("en-GB");
const jobs = (n: number) => `${formatInt(n)} ${n === 1 ? "job" : "jobs"}`;

export function useJobs() {
  const { workspaceId } = useWorkspace();
  const data = useQuery(api.jobs.list, { workspaceId });
  const byOrg = useMemo(
    () => new Map<string, Board>(data?.boards.map((b) => [b.organizationId, b])),
    [data],
  );
  return { data, byOrg };
}

export function HiringTag({ id, board }: { id: string; board: Board | undefined }) {
  if (!board?.core) return null;
  return (
    <Link className="hiring-tag" href={orgHref(id, "outreach")}>
      <BriefcaseBusiness size={12} aria-hidden /> {board.core} computational{" "}
      {board.core === 1 ? "job" : "jobs"} open
    </Link>
  );
}

function Software({ keys, max = keys.length }: { keys: string[]; max?: number }) {
  if (!keys.length) return <span className="muted">None named</span>;
  return (
    <span className="chips">
      {keys.slice(0, max).map((k) => (
        <span className="chip" key={k}>
          {TOOL.get(k)?.label ?? k}
        </span>
      ))}
      {keys.length > max ? <span className="chip-more">+{keys.length - max}</span> : null}
    </span>
  );
}

function Marks({
  job,
  readAt,
}: {
  job: Pick<Post, "postedOn" | "foundAt" | "shortTerm">;
  readAt: number | null;
}) {
  return (
    <>
      {readAt !== null && isNew(job, readAt) ? <Badge tone="accent">New</Badge> : null}
      {job.shortTerm ? <Badge>Intern or postdoc</Badge> : null}
    </>
  );
}

const ORDER: Hiring[] = ["core", "related", "none", "unknown"];
const KEY: Record<Hiring, string> = {
  core: "have computational chemistry jobs open",
  related: "have only related science jobs open",
  none: "list neither",
  unknown: "can't be read, so we can't tell",
};
const STEP = 18;
const ROWS = 7;

/** One cell per organization, in four blocks. The list below it says the same in words. */
function WhoIsHiring({ orgs, byOrg }: { orgs: OrgRow[]; byOrg: Map<string, Board> }) {
  const groups = ORDER.map((h) => ({
    h,
    list: orgs.filter((o) => hiringOf(byOrg.get(o._id)) === h),
  }));
  const cells = groups.flatMap(({ h, list }) => list.map((o) => ({ h, o })));
  return (
    <>
      <svg
        className="hiring-map"
        viewBox={`0 0 ${Math.ceil(cells.length / ROWS) * STEP + STEP / 2} ${ROWS * STEP * 0.87 + 4}`}
        aria-hidden="true"
      >
        {cells.map(({ h, o }, i) => {
          const row = i % ROWS;
          const col = Math.floor(i / ROWS);
          return (
            <polygon
              key={o._id}
              data-hiring={h}
              style={{ "--i": col } as CSSProperties}
              points={hexagon(
                (col + 0.5 + (row % 2) / 2) * STEP,
                (row + 0.6) * STEP * 0.87,
                STEP * 0.5,
              )}
            >
              <title>{`${o.name}: ${HIRING[h].toLowerCase()}`}</title>
            </polygon>
          );
        })}
      </svg>
      <ul className="hiring-key">
        {groups.map(({ h, list }) => (
          <li key={h}>
            <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
              <polygon points={hexagon(8, 9, 7)} data-hiring={h} />
            </svg>
            <Link href={`/organizations?hiring=${h}`}>
              <strong className="num">{list.length}</strong> {KEY[h]}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Which programs the teams name, and which of those Mirror Physics lists for Axon. */
function NamedSoftware({
  posts,
  chosen,
  onChoose,
}: {
  posts: Post[];
  chosen: string;
  onChoose: (key: string | null) => void;
}) {
  const tools = namedTools(posts);
  const most = tools[0]?.teams ?? 1;
  const listed = tools.filter((t) => t.axon).length;
  if (!tools.length) return <p className="muted">No job names a program we look for.</p>;
  return (
    <>
      <p className="muted">
        Teams naming each one in a computational chemistry job. Mirror Physics lists {listed} of
        these {tools.length} for Axon.
      </p>
      <ul className="tool-bars">
        {tools.slice(0, 7).map((t, i) => (
          <li key={t.key} data-axon={t.axon ? "" : undefined}>
            <button
              type="button"
              aria-pressed={chosen === t.key}
              onClick={() => onChoose(chosen === t.key ? null : t.key)}
            >
              <span className="tool-name">
                {t.label}
                {t.axon ? <span className="tool-axon">Axon</span> : null}
              </span>
              <span className="tool-bar" aria-hidden="true">
                <span style={{ width: `${(t.teams / most) * 100}%`, "--i": i } as CSSProperties} />
              </span>
              <span className="num">
                {t.teams}
                <span className="sr-only"> {t.teams === 1 ? "team" : "teams"}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

type Named = Post & { teams: OrgRow[] };

function exportJobs(rows: Named[]) {
  download(
    "axon-open-jobs.csv",
    toCsv(
      ["Job", "Organizations", "Relationship", "Kind", "Place", "Posted", "Software named", "Link"],
      rows.map((p) => [
        p.title,
        p.teams.map((o) => o.name).join("; "),
        human(p.teams[0]?.disposition ?? ""),
        p.kind === "core" ? "Computational chemistry" : "Related science",
        p.location,
        p.postedOn,
        p.tools.map((k) => TOOL.get(k)?.label ?? k).join("; "),
        p.url,
      ]),
    ),
  );
}

const PAGE = 25;
const SORTS = [
  { value: "", label: "Newest" },
  { value: "rank", label: "Best ranked organization" },
  { value: "name", label: "Organization name" },
];

function JobTable({
  posts,
  orgs,
  byOrg,
}: {
  posts: Post[];
  orgs: OrgRow[];
  byOrg: Map<string, Board>;
}) {
  const { get, set } = useUrlState();
  const filter = (patch: Record<string, string | null>) => set({ page: null, ...patch });
  const [q, kind, tool, type, rel, sort] = ["job", "kind", "tool", "type", "rel", "by"].map(
    get,
  ) as [string, string, string, string, string, string];
  const named = useMemo(() => {
    const org = new Map<string, OrgRow>(orgs.map((o) => [o._id, o]));
    const rank = (o: OrgRow | undefined) => o?.rankingScore ?? -1;
    return posts
      .map((p) => ({
        ...p,
        teams: p.orgs.flatMap((id) => org.get(id) ?? []).sort((a, b) => rank(b) - rank(a)),
      }))
      .filter((p) => p.teams.length)
      .sort((a, b) => {
        const [x, y] = [a.teams[0], b.teams[0]];
        const newest = (b.postedOn ?? "").localeCompare(a.postedOn ?? "");
        const byName = (x?.name ?? "").localeCompare(y?.name ?? "");
        if (sort === "name") return byName || newest;
        if (sort === "rank") return rank(y) - rank(x) || byName || newest;
        return newest || byName;
      });
  }, [posts, orgs, sort]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = named.filter((p) => {
    const hay = [p.title, p.location, ...p.teams.map((o) => o.name)].join(" ").toLowerCase();
    return (
      (!tool || p.tools.includes(tool)) &&
      (!type || p.teams.some((o) => o.orgType === type)) &&
      (!rel || p.teams.some((o) => o.disposition === rel)) &&
      words.every((w) => hay.includes(w))
    );
  });
  const core = matching.filter((p) => p.kind === "core");
  const view = kind === "related" || kind === "all" ? kind : "core";
  const shown =
    view === "all" ? matching : view === "core" ? core : matching.filter((p) => p.kind !== "core");
  const places = new Set(shown.flatMap((p) => p.teams.map((o) => o._id))).size;
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number(get("page")) || 1));
  return (
    <>
      <Segments
        label="Kind of job"
        value={view}
        onChange={(v) => filter({ kind: v === "core" ? null : v })}
        options={[
          { value: "core", label: "Computational chemistry", count: core.length },
          { value: "related", label: "Related science", count: matching.length - core.length },
          { value: "all", label: "Both", count: matching.length },
        ]}
      />
      <search className="filter-bar">
        <label className="field grow">
          <span>Search jobs</span>
          <span className="search-box">
            <Search size={15} aria-hidden />
            <input
              type="search"
              value={q}
              placeholder="Job title, organization or place"
              onChange={(e) => filter({ job: e.target.value })}
            />
          </span>
        </label>
        <Select
          name="Software"
          all="Any"
          value={tool}
          onChange={(v) => filter({ tool: v })}
          options={namedTools(posts).map((t) => ({ value: t.key, label: t.label }))}
        />
        <Select
          name="Organization type"
          all="All types"
          value={type}
          onChange={(v) => filter({ type: v })}
          options={Object.entries(ORG_TYPES).map(([value, l]) => ({ value, label: l }))}
        />
        <Select
          name="Relationship"
          all="Any"
          value={rel}
          onChange={(v) => filter({ rel: v })}
          options={["prospect", "potential_competitor", "existing_association", "out_of_scope"].map(
            (v) => ({ value: v, label: human(v) }),
          )}
        />
        <Select name="Sort by" value={sort} onChange={(v) => filter({ by: v })} options={SORTS} />
      </search>
      <div className="result-bar">
        <span role="status">
          {jobs(shown.length)} at {formatInt(places)}{" "}
          {places === 1 ? "organization" : "organizations"}
        </span>
        {q || tool || type || rel ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => filter({ job: null, tool: null, type: null, rel: null })}
          >
            Clear filters
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-sm push"
          disabled={!shown.length}
          onClick={() => exportJobs(shown)}
        >
          <Download size={14} aria-hidden /> Export CSV
        </button>
      </div>
      {shown.length ? (
        <div className="tbl-wrap">
          <table className="tbl job-tbl">
            <thead>
              <tr>
                <th>Job</th>
                <th>Organization</th>
                <th>Posted</th>
                <th>Software named</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice((page - 1) * PAGE, page * PAGE).map((p) => {
                const [first, ...others] = p.teams;
                if (!first) return null;
                return (
                  <tr key={p.url}>
                    <td>
                      <External href={p.url}>{p.title}</External>
                      <span className="sub">{p.location ?? "Place not given"}</span>
                      <Marks job={p} readAt={byOrg.get(first._id)?.readAt ?? null} />
                    </td>
                    <td>
                      <OrgLink id={first._id} name={first.name} tab="outreach" />
                      {others.length ? (
                        <span className="sub">
                          Same job board as {sentence.format(others.map((o) => o.name))}
                        </span>
                      ) : null}
                      <DispositionBadge value={first.disposition} />
                    </td>
                    <td className="nowrap">
                      {p.postedOn ? (
                        formatDate(p.postedOn)
                      ) : (
                        <span className="muted">No date given</span>
                      )}
                    </td>
                    <td>
                      <Software keys={p.tools} max={4} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No jobs match">
          Remove a filter or search for something broader.
        </EmptyState>
      )}
      {pages > 1 ? (
        <nav className="pager" aria-label="Pages of jobs">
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

/** Open jobs across the directory, read from each organization's own careers site. */
export function HiringView({ orgs }: { orgs: OrgRow[] }) {
  const { workspaceId } = useWorkspace();
  const { data, byOrg } = useJobs();
  const check = useMutation(api.jobs.check);
  const stop = useMutation(api.jobs.stop);
  const { busy, run, feedback } = useTask();
  const { get, set } = useUrlState();
  if (!data) return <Loading what="open jobs" />;
  const running = data.run?.status === "running" ? data.run : null;
  const read = Math.max(0, ...data.boards.map((b) => b.readAt ?? 0));
  const gaps = orgs.filter((o) => {
    const b = byOrg.get(o._id);
    return !b || b.error !== null;
  }).length;
  const start = (missing: boolean) => () => run("check", () => check({ workspaceId, missing }));
  const progress = running ? (
    <div className="hiring-progress" role="status">
      <span>
        Reading job boards: {running.total - running.left} of {running.total} done
      </span>
      <Meter value={running.total - running.left} max={running.total} label="Job boards read" />
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy !== null}
        onClick={() => run("stop", () => stop({ workspaceId }), "Stopped")}
      >
        Stop
      </button>
    </div>
  ) : null;
  if (!data.boards.length)
    return (
      <>
        {feedback}
        {progress ?? (
          <EmptyState
            title="No job boards read yet"
            icon={<BriefcaseBusiness size={22} aria-hidden />}
            action={
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy !== null || !orgs.length}
                onClick={start(false)}
              >
                Check job boards
              </button>
            }
          >
            See who is hiring computational chemists. This reads each organization's own public
            careers site. It takes about five minutes and costs nothing.
          </EmptyState>
        )}
      </>
    );
  return (
    <>
      {feedback}
      {progress}
      {gaps && !running ? (
        <Notice
          tone="warning"
          title={`${gaps} ${gaps === 1 ? "organization wasn't" : "organizations weren't"} checked, or the last check failed`}
          compact
        >
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy !== null}
            onClick={start(true)}
          >
            Check {gaps === 1 ? "it" : "them"} now
          </button>
        </Notice>
      ) : null}
      <div className="hiring-top">
        <Section
          title="Who is hiring"
          id="who"
          icon={<BriefcaseBusiness size={18} aria-hidden />}
          action={
            running ? null : (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy !== null}
                onClick={start(false)}
              >
                Check again
              </button>
            )
          }
        >
          <WhoIsHiring orgs={orgs} byOrg={byOrg} />
          <p className="muted small">
            From each organization's own careers site, last read {formatTimestamp(read || null)}. We
            go by the job title, so an unusual title can be missed. Jobs never change a fit score.
          </p>
        </Section>
        <Section title="Software they name" id="software">
          <NamedSoftware
            posts={data.posts.filter((p) => p.kind === "core")}
            chosen={get("tool")}
            onChoose={(tool) => set({ tool, kind: null, page: null })}
          />
        </Section>
      </div>
      <Section title="Open jobs" id="open-jobs">
        <JobTable posts={data.posts} orgs={orgs} byOrg={byOrg} />
      </Section>
    </>
  );
}

const FIRST = 5;

/** What one organization's own job board says today. Real posts, kept apart from the warmth check. */
export function OpenJobs({ organizationId }: { organizationId: Id<"organizations"> }) {
  const { workspaceId } = useWorkspace();
  const d = useQuery(api.jobs.get, { workspaceId, organizationId });
  const check = useMutation(api.jobs.check);
  const { busy, run, feedback } = useTask();
  const [all, setAll] = useState(false);
  if (!d) return <Loading what="open jobs" />;
  const { row } = d;
  const list = row?.jobs ?? [];
  const core = list.filter((j) => j.kind === "core");
  const named = namedTools(core.map((j) => ({ orgs: [organizationId], tools: j.tools })));
  const listed = named.filter((t) => t.axon).map((t) => t.label);
  return (
    <Section
      title="Open jobs"
      id="jobs"
      icon={<BriefcaseBusiness size={18} aria-hidden />}
      action={
        row?.status === "unread" ? null : (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy !== null || d.busy}
            onClick={() => run("check", () => check({ workspaceId, organizationId }))}
          >
            {d.reading ? "Reading…" : row ? "Check again" : "Check its job board"}
          </button>
        )
      }
    >
      {feedback}
      {row?.status === "read" && row.error ? (
        <Notice tone="warning" title="The last check failed" compact>
          These are the jobs from the check before.
        </Notice>
      ) : null}
      <p>
        {hiringNote(
          row ? { ...row, core: core.length, related: list.length - core.length } : undefined,
        )}{" "}
        {row?.url ? <External href={row.url}>See its careers page</External> : null}
      </p>
      {named.length ? (
        <p>
          The computational jobs name {sentence.format(named.map((t) => t.label))}.
          {listed.length
            ? ` Mirror Physics lists ${sentence.format(listed)} for Axon, so ask how the team runs ${listed.length === 1 ? "it" : "them"} today.`
            : ""}
        </p>
      ) : null}
      {list.length ? (
        <ul className="plain-list job-list">
          {list.slice(0, all ? list.length : FIRST).map((j) => (
            <li key={j.url}>
              <External href={j.url}>{j.title}</External>{" "}
              <Marks job={j} readAt={row?.readAt ?? null} />
              <span className="sub">
                {[
                  j.kind === "core" ? null : "Related science",
                  j.location ?? "Place not given",
                  j.postedOn ? `posted ${formatDate(j.postedOn)}` : "no date given",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {j.quote ? <q>{j.quote}</q> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {list.length > FIRST && !all ? (
        <button type="button" className="btn show-all" onClick={() => setAll(true)}>
          Show all {list.length} jobs
        </button>
      ) : null}
      {row?.readAt ? (
        <p className="muted small">
          Read from its own careers site {formatTimestamp(row.readAt)}. Jobs never change a fit
          score.
        </p>
      ) : null}
    </Section>
  );
}

/** The count for the facts list. A board nobody could read is unknown, never zero. */
export function JobsFact({ organizationId }: { organizationId: Id<"organizations"> }) {
  const { workspaceId } = useWorkspace();
  const d = useQuery(api.jobs.get, { workspaceId, organizationId });
  if (d?.row?.status !== "read") return "Unknown";
  const n = d.row.jobs.filter((j) => j.kind === "core").length;
  return <Link href={orgHref(organizationId, "outreach")}>{n || "None listed"}</Link>;
}

/** The newest computational posts at prospects, for Overview. Says nothing until a check has run. */
export function LatestJobs({ orgs }: { orgs: OrgRow[] }) {
  const { data, byOrg } = useJobs();
  if (!data?.boards.length) return null;
  const prospects = new Map<string, OrgRow>(
    orgs.filter((o) => o.disposition === "prospect").map((o) => [o._id, o]),
  );
  const newest = data.posts
    .filter((p) => p.kind === "core" && p.postedOn && p.orgs.some((id) => prospects.has(id)))
    .sort((a, b) => (b.postedOn ?? "").localeCompare(a.postedOn ?? ""))
    .slice(0, FIRST);
  if (!newest.length) return null;
  return (
    <Section
      title="Hiring now"
      id="hiring"
      icon={<BriefcaseBusiness size={18} aria-hidden />}
      action={<Link href="/organizations?view=hiring">See all open jobs</Link>}
    >
      <p className="muted">
        The newest computational chemistry jobs at prospects, from their own careers sites.
      </p>
      <ul className="plain-list job-list">
        {newest.map((p) => {
          const id = p.orgs.find((x) => prospects.has(x));
          const o = id ? prospects.get(id) : undefined;
          return o ? (
            <li key={p.url}>
              <OrgLink id={o._id} name={o.name} tab="outreach" />
              <External href={p.url}>{p.title}</External>{" "}
              <Marks job={p} readAt={byOrg.get(o._id)?.readAt ?? null} />
              <span className="sub">
                {[p.location, p.postedOn ? `posted ${formatDate(p.postedOn)}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </li>
          ) : null;
        })}
      </ul>
    </Section>
  );
}
