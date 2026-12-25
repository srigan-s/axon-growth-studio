"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CircleHelp, FlaskConical } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { CAPABILITIES } from "../../../../domain/capabilities";
import { DEFAULT_WEIGHTS, DIMENSION_LABELS, type Dimension } from "../../../../domain/scoring";
import { human, OUTREACH_KINDS } from "../../../../domain/stages";
import { DraftCard } from "../../../_components/DraftCard";
import { Meter, PageHeader, ScoreRing, Section } from "../../../_components/kit";
import { Opportunity } from "../../../_components/Opportunity";
import { Proposal } from "../../../_components/Proposal";
import { RunView } from "../../../_components/RunView";
import {
  Chips,
  DispositionBadge,
  External,
  Loading,
  label,
  orgHref,
  Select,
  StarButton,
  useTask,
  useUrlState,
} from "../../../_components/studio";
import { Tracking } from "../../../_components/Tracking";
import { Badge, EmptyState, Notice } from "../../../_components/ui";
import { useWorkspace } from "../../../_components/Workspace";
import { formatDate, formatTimestamp } from "../../../_lib/format";

type Data = FunctionReturnType<typeof api.organizations.get>;
type Claim = Data["claims"][number];
const TABS = [
  ["overview", "Overview"],
  ["evidence", "Evidence"],
  ["qualification", "Qualification"],
  ["workflows", "Scientific workflows"],
  ["opportunities", "Axon opportunities"],
  ["contacts", "Contacts"],
  ["proposal", "Pilot proposal"],
  ["outreach", "Outreach"],
  ["activity", "Activity"],
] as const;
const day = (n: number | null | undefined) =>
  n ? formatDate(new Date(n).toISOString().slice(0, 10)) : "Never";

function useStartResearch(d: Data) {
  const { workspaceId } = useWorkspace();
  const start = useMutation(api.research.start);
  const task = useTask();
  return {
    ...task,
    begin: () =>
      task.run(
        "research",
        () => start({ workspaceId, organizationId: d.org._id, fresh: true, mode: "rules" }),
        "Research started",
      ),
  };
}

function Overview({ d }: { d: Data }) {
  const o = d.org;
  const a = d.assessment;
  const strong = a
    ? [...a.dimensions]
        .filter((x) => x.score !== null)
        .sort((x, y) => (y.score ?? 0) - (x.score ?? 0))
        .slice(0, 3)
    : [];
  const gaps = a ? [...new Set(a.dimensions.flatMap((x) => x.missing))].slice(0, 6) : [];
  const facts: [string, React.ReactNode][] = [
    ["Type", label(o.orgType)],
    ["Location", [o.city, o.country].filter(Boolean).join(", ") || "Unknown"],
    [
      "Website",
      o.website ? (
        <External key="site" href={o.website}>
          {o.domain ?? o.website}
        </External>
      ) : (
        "Unknown"
      ),
    ],
    ["Relevant publications", o.topicWorks ?? "Unknown"],
    ["All publications", o.worksCount ?? "Unknown"],
    ["Trial phases", o.stages.length ? o.stages.map(human).join(", ") : "None found"],
    [
      "Registry IDs",
      o.rorId ? (
        <External
          key="ror"
          href={o.rorId.startsWith("http") ? o.rorId : `https://ror.org/${o.rorId}`}
        >
          ROR
        </External>
      ) : (
        "None"
      ),
    ],
    ["Updated", day(o.updatedAt)],
  ];
  return (
    <div className="grid-main">
      <div>
        <Section id="why" title="Why this organization">
          {strong.length ? (
            <ul className="reasons">
              {strong.map((x) => (
                <li key={x.dimension}>
                  <strong>
                    {DIMENSION_LABELS[x.dimension as Dimension]}:{" "}
                    <span className="num">{Math.round(x.score ?? 0)}</span>
                  </strong>
                  <p>{x.rationale}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No public evidence supports a score yet.</p>
          )}
        </Section>
        <Section id="gaps" title="What is still unknown">
          {gaps.length ? (
            <ul className="checklist unknowns">
              {gaps.map((g) => (
                <li key={g}>
                  <CircleHelp size={16} aria-hidden />
                  {g}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No open gaps recorded.</p>
          )}
        </Section>
        <Section id="science" title="Research profile">
          <dl className="profile">
            <div>
              <dt>Focus</dt>
              <dd>
                <Chips keys={o.focus} max={12} />
              </dd>
            </div>
            <div>
              <dt>Tools named</dt>
              <dd>
                <Chips keys={o.tools} max={12} />
              </dd>
            </div>
            <div>
              <dt>Modalities</dt>
              <dd>
                <Chips keys={o.modalities} max={12} />
              </dd>
            </div>
            <div>
              <dt>Therapeutic areas</dt>
              <dd>
                <Chips keys={o.therapeuticAreas} max={12} />
              </dd>
            </div>
          </dl>
        </Section>
      </div>
      <div>
        <Section id="track" title="Tracking" tone="panel">
          <Tracking key={o._id} org={o} />
        </Section>
        <Section id="facts" title="Facts" tone="panel">
          <dl className="counts">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>
    </div>
  );
}

function Evidence({ d }: { d: Data }) {
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const { get, set } = useUrlState();
  const focus = get("claim");
  const source = new Map(d.sources.map((s) => [s.key, s]));
  const types = [...new Set(d.claims.map((c) => c.claimType))].sort();
  const shown = d.claims.filter((c) =>
    focus ? c.ref === focus : (!type || c.claimType === type) && (!status || c.status === status),
  );
  const groups = new Map<string, Claim[]>();
  for (const c of shown) groups.set(c.sourceId, [...(groups.get(c.sourceId) ?? []), c]);
  if (!d.sources.length)
    return (
      <EmptyState title="No sources yet">
        Run research to look for publications, trials, grants and the official website.
      </EmptyState>
    );
  return (
    <>
      <Notice
        compact
        title="Checks confirm that each excerpt is in the source and is about this organization. They do not prove the source is right."
      />
      <div className="filter-bar">
        <Select
          name="Finding"
          all="All findings"
          value={type}
          onChange={setType}
          options={types.map((t) => ({ value: t, label: human(t) }))}
        />
        <Select
          name="Check result"
          all="All results"
          value={status}
          onChange={setStatus}
          options={[...new Set(d.claims.map((c) => c.status))].map((s) => ({
            value: s,
            label: human(s),
          }))}
        />
        {focus ? (
          <button type="button" className="btn btn-sm" onClick={() => set({ claim: null })}>
            Show all evidence
          </button>
        ) : null}
        <span className="sub push" role="status">
          {shown.length} findings from {groups.size} sources ({d.sources.length} stored)
        </span>
      </div>
      <h2 className="sr-only">Findings by source</h2>
      <ul className="sources">
        {[...groups].map(([key, claims]) => {
          const s = source.get(key);
          return (
            <li key={key}>
              <header>
                <h3>{s ? <External href={s.url}>{s.title}</External> : key}</h3>
                <p className="sub">
                  {s
                    ? `${[...new Set([label(s.sourceType), human(s.provider)])].join(" · ")} · ${s.publishedAt ? `published ${formatDate(s.publishedAt)}` : "undated"} · retrieved ${day(s.retrievedAt)}`
                    : ""}
                </p>
              </header>
              <ul className="evidence">
                {claims.map((c) => (
                  <li key={c.ref}>
                    <p>
                      {c.statement}{" "}
                      {c.status === "eligible" ? null : (
                        <Badge tone="warning">{human(c.status)}</Badge>
                      )}
                    </p>
                    <blockquote>{c.excerpt}</blockquote>
                    <details className="more">
                      <summary>
                        {human(c.classification)}, {c.confidence} confidence,{" "}
                        {c.checks.filter((x) => x.passed).length} of {c.checks.length} checks passed
                      </summary>
                      <ul className="fact-list">
                        {c.checks.map((x) => (
                          <li key={x.name}>
                            {x.passed ? "Passed" : "Failed"}: {human(x.name)}
                            {x.note ? ` (${x.note})` : ""}
                          </li>
                        ))}
                        <li>Extracted by {c.extractor}</li>
                      </ul>
                    </details>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Qualification({ d }: { d: Data }) {
  const a = d.assessment;
  if (!a)
    return (
      <EmptyState title="Not scored yet">
        Run research to collect the evidence a score needs.
      </EmptyState>
    );
  return (
    <div className="grid-main">
      <div>
        <Section id="dims" title="Six dimensions">
          <ul className="dims">
            {a.dimensions.map((x) => {
              const name = DIMENSION_LABELS[x.dimension as Dimension];
              return (
                <li className="dim" key={x.dimension}>
                  <span className="dim-name">
                    {name}
                    <span className="w num">{DEFAULT_WEIGHTS[x.dimension as Dimension]}%</span>
                  </span>
                  <Meter value={x.score} max={100} label={name} />
                  <span className="dim-tier num">
                    {x.score === null ? "Unknown" : Math.round(x.score)}
                  </span>
                  <div className="dim-basis">
                    <p>{x.rationale}</p>
                    {x.supporting.length || x.missing.length || x.contradicting.length ? (
                      <details className="more">
                        <summary>
                          {x.supporting.length} supporting, {x.contradicting.length} contradicting,{" "}
                          {x.missing.length} missing
                          {x.score === null ? "" : `, ${x.confidence ?? "unknown"} confidence`}
                        </summary>
                        {(
                          [
                            ["Supporting", x.supporting],
                            ["Contradicting", x.contradicting],
                          ] as const
                        ).map(([t, list]) =>
                          list.length ? (
                            <div key={t}>
                              <h4>{t}</h4>
                              <ul className="fact-list">
                                {list.map((e) => (
                                  <li key={e.claimId ?? `${e.label} ${e.url}`}>
                                    {e.claimId ? (
                                      <>
                                        <Link
                                          href={`${orgHref(d.org._id, "evidence")}&claim=${e.claimId}`}
                                        >
                                          {e.label}
                                        </Link>{" "}
                                        <External href={e.url}>Source</External>
                                      </>
                                    ) : (
                                      <External href={e.url}>{e.label}</External>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null,
                        )}
                        {x.missing.length ? (
                          <>
                            <h4>Missing</h4>
                            <ul className="fact-list">
                              {x.missing.map((m) => (
                                <li key={m}>{m}</li>
                              ))}
                            </ul>
                          </>
                        ) : null}
                      </details>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      </div>
      <div>
        <Section id="how" title="How to read this" tone="panel">
          <p>
            <strong>Fit</strong> averages only the dimensions with evidence.{" "}
            <strong>Coverage</strong> is how much of the scoring weight has evidence. An unknown is
            never counted as zero.
          </p>
          <dl className="counts">
            <div>
              <dt>Observed fit</dt>
              <dd className="num">
                {a.observedFit === null ? "Unknown" : a.observedFit.toFixed(1)}
              </dd>
            </div>
            <div>
              <dt>Coverage</dt>
              <dd className="num">{Math.round(a.coverage)}%</dd>
            </div>
            <div>
              <dt>Ranking score</dt>
              <dd className="num">
                {a.rankingScore === null ? "None" : a.rankingScore.toFixed(1)}
              </dd>
            </div>
            <div>
              <dt>Checked</dt>
              <dd>{day(a.checkedAt)}</dd>
            </div>
            <div>
              <dt>Algorithm</dt>
              <dd>{a.pipelineVersion}</dd>
            </div>
          </dl>
        </Section>
        <Section id="hist" title="Score history" tone="panel">
          <ul className="plain-list">
            {d.history.map((h) => (
              <li key={h.version}>
                <span className="num">
                  <strong>{h.observedFit === null ? "Unknown" : Math.round(h.observedFit)}</strong>{" "}
                  fit, {Math.round(h.coverage)}% coverage
                </span>
                <span className="sub">
                  {human(h.trigger)}, {formatTimestamp(h.at)}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

function Workflows({ d }: { d: Data }) {
  const claims = new Map(d.claims.map((c) => [c.ref, c]));
  const work = new Map<string, Claim[]>();
  for (const c of d.claims)
    if (c.claimType === "workflow" && c.status === "eligible")
      work.set(c.claimKey, [...(work.get(c.claimKey) ?? []), c]);
  if (!work.size && !d.assessment?.matches.length)
    return (
      <EmptyState title="No workflows found">
        No public source describes a computational workflow for this organization.
      </EmptyState>
    );
  return (
    <>
      <Section id="wf" title="Observed workflows">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Workflow</th>
                <th>Mentions</th>
                <th>Example from a source</th>
              </tr>
            </thead>
            <tbody>
              {[...work]
                .sort((x, y) => y[1].length - x[1].length)
                .map(([k, cs]) => (
                  <tr key={k}>
                    <td>
                      <strong>{label(k)}</strong>
                    </td>
                    <td className="num">{cs.length}</td>
                    <td className="quote">{cs[0]?.excerpt}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section id="match" title="Axon capability matches">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Capability</th>
                <th>Match</th>
                <th>Shared workflows</th>
                <th>Shared tools</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {(d.assessment?.matches ?? []).map((m) => (
                <tr key={m.capabilityKey}>
                  <td>
                    <strong>
                      {CAPABILITIES.find((c) => c.key === m.capabilityKey)?.name ?? m.capabilityKey}
                    </strong>
                  </td>
                  <td className="num">{Math.round(m.score)}</td>
                  <td>
                    <Chips keys={m.workflowKeys} />
                  </td>
                  <td>
                    <Chips keys={m.toolKeys} />
                  </td>
                  <td>{m.claimIds.filter((c) => claims.has(c)).length} findings</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Matches compare observed work with capabilities Mirror Physics describes publicly. A match
          is a reason to ask, not proof of need.
        </p>
      </Section>
    </>
  );
}

function Contacts({ d }: { d: Data }) {
  if (!d.contacts.length)
    return (
      <EmptyState title="No contacts found">
        Public sources did not name a relevant person with a clear role here. No names or email
        addresses are guessed.
      </EmptyState>
    );
  return (
    <>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Person</th>
              <th>Role</th>
              <th>Why them</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {d.contacts.map((c) => (
              <tr key={c._id}>
                <td>
                  <strong>{c.name}</strong>
                </td>
                <td>
                  {c.role ?? "Role unknown"}
                  <span className="sub">
                    {c.basis === "official_page"
                      ? "Listed on the official website"
                      : c.basis === "grant_pi"
                        ? "Grant principal investigator"
                        : "Paper author, may have moved"}
                  </span>
                </td>
                <td>{c.reason}</td>
                <td>
                  <External href={c.sourceUrl}>{c.sourceTitle}</External>
                  <span className="sub">Seen {formatDate(c.seenOn ?? "")}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Confirm each person's current role before writing. This app does not find or guess email
        addresses.
      </p>
    </>
  );
}

function Outreach({ d }: { d: Data }) {
  const { workspaceId } = useWorkspace();
  const create = useMutation(api.outreach.create);
  const { busy, run, feedback } = useTask();
  const [kind, setKind] = useState<(typeof OUTREACH_KINDS)[number]>("introduction");
  const [to, setTo] = useState("");
  const [cap, setCap] = useState("");
  return (
    <>
      {feedback}
      {d.org.disposition !== "prospect" ? (
        <Notice tone="warning" title={`${human(d.org.disposition)}: check before contacting`}>
          {d.org.dispositionReason}
        </Notice>
      ) : null}
      {d.opportunities.length ? (
        <form
          className="launch"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              "create",
              () =>
                create({
                  workspaceId,
                  organizationId: d.org._id,
                  kind,
                  recipient: to || null,
                  capabilityKey: cap || null,
                }),
              "Draft written",
            );
          }}
        >
          <Select
            name="Message type"
            value={kind}
            onChange={(v) => setKind(v as typeof kind)}
            options={OUTREACH_KINDS.map((k) => ({ value: k, label: human(k) }))}
          />
          <Select
            name="Recipient"
            all="Choose later"
            value={to}
            onChange={setTo}
            options={d.contacts.map((c) => ({
              value: c.name,
              label: c.role ? `${c.name}, ${c.role}` : c.name,
            }))}
          />
          <Select
            name="About"
            all="Strongest opportunity"
            value={cap}
            onChange={setCap}
            options={d.opportunities.map((o) => ({ value: o.capabilityKey, label: o.title }))}
          />
          <button type="submit" className="btn btn-primary" disabled={busy !== null}>
            {busy ? "Writing…" : "Write draft"}
          </button>
        </form>
      ) : (
        <EmptyState title="Nothing to write about yet">
          A draft must cite an observed workflow. Run research first.
        </EmptyState>
      )}
      <h2 className="sr-only">Drafts</h2>
      <div className="stack">
        {d.drafts.map((x) => (
          <DraftCard key={x._id} draft={x} orgName={d.org.name} issues={x.issues} />
        ))}
      </div>
    </>
  );
}

function ActivityTab({ d }: { d: Data }) {
  const { workspaceId } = useWorkspace();
  const latest = useQuery(api.research.forOrg, { workspaceId, organizationId: d.org._id });
  const add = useMutation(api.organizations.addNote);
  const { busy, run, feedback } = useTask();
  return (
    <div className="grid-main">
      <div>
        <Section id="run" title="Latest research run">
          {latest === undefined ? (
            <Loading what="research" />
          ) : latest ? (
            <RunView run={latest} />
          ) : (
            <p className="muted">This organization has not been researched.</p>
          )}
        </Section>
      </div>
      <div>
        <Section id="notes" title="Notes" tone="panel">
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const el = e.currentTarget;
              void run("note", async () => {
                await add({
                  workspaceId,
                  organizationId: d.org._id,
                  body: String(new FormData(el).get("body")),
                });
                el.reset();
              });
            }}
          >
            {feedback}
            <label className="field">
              <span>Add a note</span>
              <textarea name="body" required rows={3} maxLength={4000} />
            </label>
            <button type="submit" className="btn" disabled={busy !== null}>
              Add note
            </button>
          </form>
          <ul className="plain-list">
            {d.notes.map((n) => (
              <li key={`${n.at}`}>
                <p>{n.body}</p>
                <span className="sub">{formatTimestamp(n.at)}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section id="stages" title="Stage history" tone="panel">
          {d.events.length ? (
            <ul className="plain-list">
              {d.events.map((e) => (
                <li key={`${e.at}${e.to}`}>
                  <span>
                    {human(e.from)} → {human(e.to)}
                  </span>
                  {e.note ? <p>{e.note}</p> : null}
                  <span className="sub">
                    {e.actor.startsWith("system") ? "Research workflow" : "Person"},{" "}
                    {formatTimestamp(e.at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No stage changes yet.</p>
          )}
        </Section>
        <Section id="decisions" title="Outreach decisions" tone="panel">
          {d.approvals.length ? (
            <ul className="plain-list">
              {d.approvals.map((x) => (
                <li key={x._id}>
                  <span>
                    {human(x.decision)}: {x.subject}
                  </span>
                  {x.note ? <p>{x.note}</p> : null}
                  <span className="sub">{formatTimestamp(x.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No decisions yet.</p>
          )}
        </Section>
      </div>
    </div>
  );
}

function Workspace({ d }: { d: Data }) {
  const { workspaceId } = useWorkspace();
  const star = useMutation(api.organizations.setShortlisted);
  const { get } = useUrlState();
  const { busy, begin, run, feedback } = useStartResearch(d);
  const o = d.org;
  const tab = TABS.find(([k]) => k === get("tab"))?.[0] ?? "overview";
  const count: Partial<Record<(typeof TABS)[number][0], number>> = {
    evidence: d.claims.length,
    opportunities: d.opportunities.length,
    contacts: d.contacts.length,
    outreach: d.drafts.length,
  };
  return (
    <>
      <PageHeader
        title={o.name}
        crumbs={[{ label: "Organizations", href: "/organizations" }, { label: o.name }]}
        sub={`${label(o.orgType)}${o.country ? ` in ${[o.city, o.country].filter(Boolean).join(", ")}` : ""}. Stage: ${human(o.stage).toLowerCase()}.`}
        actions={
          <>
            <ScoreRing
              value={o.observedFit === null ? null : Math.round(o.observedFit)}
              size={64}
            />
            <span className="ring-note">
              Observed fit<strong className="num">{Math.round(o.coverage)}% covered</strong>
            </span>
            <StarButton
              on={o.shortlisted}
              name={o.name}
              onClick={() =>
                run("star", () =>
                  star({ workspaceId, organizationId: o._id, shortlisted: !o.shortlisted }),
                )
              }
            />
            {o.researchStatus === "running" ? (
              <Link className="btn" href={orgHref(o._id, "activity")}>
                Research running
              </Link>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy !== null}
                onClick={begin}
              >
                <FlaskConical size={15} aria-hidden />{" "}
                {busy === "research"
                  ? "Starting…"
                  : o.researchStatus === "none"
                    ? "Run research"
                    : "Research again"}
              </button>
            )}
          </>
        }
      />
      {feedback}
      {d.canonical && o.duplicateOf ? (
        <Notice tone="warning" title="This record was merged">
          Its evidence now lives in <Link href={orgHref(o.duplicateOf)}>{d.canonical}</Link>.
        </Notice>
      ) : null}
      {o.disposition !== "prospect" ? (
        <div className="row">
          <DispositionBadge value={o.disposition} />
          <span>{o.dispositionReason}</span>
        </div>
      ) : null}
      <nav className="tabs" aria-label="Organization sections">
        <ul>
          {TABS.map(([k, name]) => (
            <li key={k}>
              <Link
                className={`tab${k === tab ? " tab-on" : ""}`}
                aria-current={k === tab ? "page" : undefined}
                href={orgHref(o._id, k)}
                scroll={false}
              >
                {name}
                {count[k] ? <span className="seg-count num">{count[k]}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="tab-body">
        {tab === "overview" ? (
          <Overview d={d} />
        ) : tab === "evidence" ? (
          <Evidence d={d} />
        ) : tab === "qualification" ? (
          <Qualification d={d} />
        ) : tab === "workflows" ? (
          <Workflows d={d} />
        ) : tab === "opportunities" ? (
          d.opportunities.length ? (
            <div className="stack">
              <h2 className="sr-only">Opportunities to validate</h2>
              {d.opportunities.map((x) => (
                <Opportunity
                  key={x._id}
                  o={x}
                  sourceUrl={(k) => d.sources.find((s) => s.key === k) ?? null}
                />
              ))}
            </div>
          ) : (
            <EmptyState title="No opportunities yet">
              Research proposes one only when an observed workflow matches a capability Axon
              documents.
            </EmptyState>
          )
        ) : tab === "contacts" ? (
          <Contacts d={d} />
        ) : tab === "proposal" ? (
          <Proposal data={d} />
        ) : tab === "outreach" ? (
          <Outreach d={d} />
        ) : (
          <ActivityTab d={d} />
        )}
      </div>
    </>
  );
}

export default function OrganizationPage() {
  const { id } = useParams<{ id: string }>();
  const { workspaceId } = useWorkspace();
  const d = useQuery(api.organizations.get, {
    workspaceId,
    organizationId: id as Id<"organizations">,
  });
  return d ? <Workspace d={d} /> : <Loading what="organization" />;
}
