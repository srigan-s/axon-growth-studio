"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { modelName } from "../../../../domain/budget";
import { CAPABILITIES } from "../../../../domain/capabilities";
import { RUBRICS } from "../../../../domain/explain";
import { aboutThisTry, readFeedback } from "../../../../domain/feedback";
import { nothingToSend } from "../../../../domain/journey";
import { readScorecard } from "../../../../domain/pilot";
import { DEFAULT_WEIGHTS, DIMENSION_LABELS, type Dimension } from "../../../../domain/scoring";
import { human, OUTREACH_KINDS } from "../../../../domain/stages";
import { CustomerSteps } from "../../../_components/CustomerSteps";
import { DemoInMessage, Demos } from "../../../_components/Demos";
import { DraftCard } from "../../../_components/DraftCard";
import { MetricNote, RubricRules } from "../../../_components/explain";
import { Feedback } from "../../../_components/Feedback";
import { FieldNotes } from "../../../_components/FieldNotes";
import { FilmPlayer } from "../../../_components/FilmPlayer";
import { HexScore } from "../../../_components/HexScore";
import { JobsFact, OpenJobs } from "../../../_components/Jobs";
import { Meter, PageHeader, ScoreRing, Section } from "../../../_components/kit";
import { Opportunity } from "../../../_components/Opportunity";
import { Plan } from "../../../_components/Plan";
import { Proposal } from "../../../_components/Proposal";
import { Ready } from "../../../_components/Ready";
import { RunView } from "../../../_components/RunView";
import { Scorecard } from "../../../_components/Scorecard";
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
import { Teams } from "../../../_components/Teams";
import { Tracking } from "../../../_components/Tracking";
import { Badge, EmptyState, Notice } from "../../../_components/ui";
import { Warmth } from "../../../_components/Warmth";
import { useWorkspace } from "../../../_components/Workspace";
import { formatDate, formatTimestamp } from "../../../_lib/format";

type Data = FunctionReturnType<typeof api.organizations.get>;
type Claim = Data["claims"][number];
const TABS = [
  ["fit", "Fit"],
  ["evidence", "Evidence"],
  ["match", "Axon match"],
  ["outreach", "Outreach"],
  ["pilot", "Pilot"],
  ["history", "History"],
] as const;
/** Earlier tab names, so saved links still open the right place. */
const RENAMED: Record<string, (typeof TABS)[number][0]> = {
  overview: "fit",
  qualification: "fit",
  workflows: "match",
  opportunities: "match",
  proposal: "pilot",
  contacts: "outreach",
  activity: "history",
};
/** Sources shown before "Show all". */
const FIRST = 8;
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
        () => start({ workspaceId, organizationId: d.org._id, fresh: true }),
        "Research started",
      ),
  };
}

function Evidence({ d }: { d: Data }) {
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [all, setAll] = useState(false);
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
        {[...groups].slice(0, all || focus ? undefined : FIRST).map(([key, claims], i) => {
          const s = source.get(key);
          return (
            <li key={key}>
              <details open={i === 0 || Boolean(focus)}>
                <summary>
                  <h3>{s?.title ?? key}</h3>
                  <span className="sub">
                    {claims.length} {claims.length === 1 ? "finding" : "findings"}
                  </span>
                </summary>
                <p className="sub">
                  {s ? (
                    <>
                      <External href={s.url}>Open source</External>
                      {` · ${[...new Set([label(s.sourceType), human(s.provider)])].join(" · ")} · ${s.publishedAt ? `published ${formatDate(s.publishedAt)}` : "undated"} · retrieved ${day(s.retrievedAt)}`}
                    </>
                  ) : null}
                </p>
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
                          {c.checks.filter((x) => x.passed).length} of {c.checks.length} checks
                          passed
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
              </details>
            </li>
          );
        })}
      </ul>
      {!all && !focus && groups.size > FIRST ? (
        <button type="button" className="btn show-all" onClick={() => setAll(true)}>
          Show all {groups.size} sources
        </button>
      ) : null}
    </>
  );
}

function FitTab({ d }: { d: Data }) {
  const o = d.org;
  const a = d.assessment;
  const known = (a?.dimensions ?? []).filter((x) => x.score !== null);
  const best = [...known].sort((x, y) => (y.score ?? 0) - (x.score ?? 0))[0];
  const facts: [string, React.ReactNode][] = [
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
    ["Trial phases", o.stages.length ? o.stages.map(human).join(", ") : "None found"],
    ["Computational jobs open", <JobsFact key="jobs" organizationId={o._id} />],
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
  ];
  return (
    <div className="grid-main">
      <div>
        {o.about ? (
          <Section id="who" title="Who they are">
            <p>{o.about.text}</p>
            <p className="muted small written-by">
              Written by {modelName(o.about.model)} from public records.
            </p>
          </Section>
        ) : null}
        {a ? (
          <>
            <Section id="dims" title="How well it fits">
              <div className="fit-glance">
                <HexScore
                  scores={a.dimensions.map((x) => ({
                    key: x.dimension,
                    name: DIMENSION_LABELS[x.dimension as Dimension],
                    score: x.score,
                  }))}
                />
                <div>
                  <p>
                    {known.length} of {a.dimensions.length} scores have evidence.
                    {best && best.score !== null
                      ? ` The strongest is ${DIMENSION_LABELS[best.dimension as Dimension].toLowerCase()} at ${Math.round(best.score)}.`
                      : ""}{" "}
                    A dashed wedge is unknown, not zero.
                  </p>
                  {a.note ? (
                    <div className="fit-note">
                      <h3>In plain words</h3>
                      <p>{a.note.text}</p>
                      <p className="muted small written-by">
                        Written by {modelName(a.note.model)}. The scores themselves are fixed math.
                      </p>
                    </div>
                  ) : null}
                  <MetricNote of={["fit", "coverage"]} />
                </div>
              </div>
              <ul className="dims">
                {a.dimensions.map((x) => {
                  const name = DIMENSION_LABELS[x.dimension as Dimension];
                  return (
                    <li className="dim" key={x.dimension} data-hue={x.dimension}>
                      <span className="dim-name">
                        {name}
                        <span className="w num">{DEFAULT_WEIGHTS[x.dimension as Dimension]}%</span>
                      </span>
                      <Meter value={x.score} max={100} label={name} />
                      <span className="dim-tier num">
                        {x.score === null ? "Unknown" : Math.round(x.score)}
                      </span>
                      <details className="dim-basis">
                        <summary>{RUBRICS[x.dimension as Dimension].question}</summary>
                        <p>{x.rationale}</p>
                        <details className="more rules">
                          <summary>How this is scored</summary>
                          <RubricRules r={RUBRICS[x.dimension as Dimension]} />
                        </details>
                        {x.supporting.length || x.missing.length || x.contradicting.length ? (
                          <details className="more">
                            <summary>
                              {x.supporting.length} supporting, {x.contradicting.length}{" "}
                              contradicting, {x.missing.length} missing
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
                      </details>
                    </li>
                  );
                })}
              </ul>
            </Section>

            <details className="more">
              <summary>Ranking score and check date</summary>
              <MetricNote of={["ranking", "confidence"]} />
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
              </dl>
            </details>
          </>
        ) : (
          <EmptyState title="Not scored yet">
            Run research to collect the evidence a score needs.
          </EmptyState>
        )}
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

function MatchTab({ d }: { d: Data }) {
  const { workspaceId } = useWorkspace();
  const [all, setAll] = useState(false);
  const demos = useQuery(api.demos.get, { workspaceId, organizationId: d.org._id });
  const claims = new Map(d.claims.map((c) => [c.ref, c]));
  const work = new Map<string, Claim[]>();
  for (const c of d.claims)
    if (c.claimType === "workflow" && c.status === "eligible")
      work.set(c.claimKey, [...(work.get(c.claimKey) ?? []), c]);
  if (!work.size && !d.assessment?.matches.length)
    return (
      <>
        <Demos organizationId={d.org._id} />
        <EmptyState title="No workflows found">
          No public source describes a computational workflow for this organization.
        </EmptyState>
      </>
    );
  return (
    <>
      <Demos organizationId={d.org._id} />
      <Section id="opps" title="Where Axon might help" tone="bare">
        <MetricNote of={["match", "value"]} />
        {d.opportunities.length ? (
          <div className="stack">
            {d.opportunities.map((x, i) => (
              <Opportunity
                key={x._id}
                o={x}
                first={i === 0}
                parts={
                  d.assessment?.matches.find((m) => m.capabilityKey === x.capabilityKey)
                    ?.components ?? null
                }
                demos={demos?.matches}
                sourceUrl={(k) => d.sources.find((s) => s.key === k) ?? null}
              />
            ))}
          </div>
        ) : (
          <EmptyState title="No opportunities yet">
            Research proposes one only when an observed workflow matches a capability Axon
            documents.
          </EmptyState>
        )}
      </Section>
      <Section id="wf" title="Work they publish">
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
                .slice(0, all ? undefined : 5)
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
        {work.size > 5 && !all ? (
          <button type="button" className="btn btn-sm" onClick={() => setAll(true)}>
            Show all {work.size}
          </button>
        ) : null}
      </Section>
      {d.assessment?.matches.length ? (
        <details className="more">
          <summary>All {d.assessment.matches.length} capability matches</summary>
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
                {d.assessment.matches.map((m) => (
                  <tr key={m.capabilityKey}>
                    <td>
                      <strong>
                        {CAPABILITIES.find((c) => c.key === m.capabilityKey)?.name ??
                          m.capabilityKey}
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
            Matches compare observed work with capabilities Mirror Physics describes publicly. A
            match is a reason to ask, not proof of need.
          </p>
        </details>
      ) : null}
    </>
  );
}

function Contacts({ d }: { d: Data }) {
  const [all, setAll] = useState(false);
  if (!d.contacts.length)
    return d.org.researchStatus === "completed" ? (
      <EmptyState title="No contacts found">
        Public sources did not name a relevant person with a clear role here. No names or email
        addresses are guessed.
      </EmptyState>
    ) : (
      <EmptyState title="No contacts yet">
        Run research first. It lists people that public sources name in a relevant role.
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
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {d.contacts.slice(0, all ? undefined : 5).map((c) => (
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
                <td>
                  <External href={c.sourceUrl}>{c.sourceTitle}</External>
                  <span className="sub">Seen {formatDate(c.seenOn ?? "")}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d.contacts.length > 5 && !all ? (
        <button type="button" className="btn btn-sm" onClick={() => setAll(true)}>
          Show all {d.contacts.length}
        </button>
      ) : null}
      <p className="muted small">
        Confirm each person's current role before writing. This app does not find or guess email
        addresses.
      </p>
    </>
  );
}

function OutreachTab({ d }: { d: Data }) {
  const { workspaceId } = useWorkspace();
  const create = useMutation(api.outreach.create);
  const { busy, run, feedback } = useTask();
  const [kind, setKind] = useState<(typeof OUTREACH_KINDS)[number]>("pilot_invitation");
  const [to, setTo] = useState("");
  const [cap, setCap] = useState("");
  const about = cap || d.opportunities.find((o) => o.review !== "dismissed")?.capabilityKey;
  return (
    <>
      <FilmPlayer data={d} />
      <Section id="drafts" title="Messages">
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
            {about ? <DemoInMessage organizationId={d.org._id} capabilityKey={about} /> : null}
          </form>
        ) : (
          <EmptyState title="Nothing to write about yet">{nothingToSend(d.org)}</EmptyState>
        )}
        <div className="stack">
          {d.drafts.map((x, i) => (
            <DraftCard
              key={x._id}
              draft={x}
              orgName={d.org.name}
              title={human(x.kind)}
              issues={x.issues}
              first={i === 0}
            />
          ))}
        </div>
      </Section>
      <Section id="people" title="People to contact">
        <Contacts d={d} />
      </Section>
      <Warmth organizationId={d.org._id} />
      <OpenJobs organizationId={d.org._id} />
    </>
  );
}

function PilotTab({ d }: { d: Data }) {
  const { workspaceId } = useWorkspace();
  const organizationId = d.org._id;
  const pilot = useQuery(api.pilots.get, { workspaceId, organizationId });
  const said = useQuery(api.feedback.forOrg, { workspaceId, organizationId });
  const plan = useQuery(api.plans.forOrg, { workspaceId, organizationId });
  const card = pilot?.cards[0];
  const heard = readFeedback(aboutThisTry(said?.answers ?? [], card));
  const passed = Boolean(card?.tries && readScorecard(card).passed);
  return (
    <>
      <div className="pilot-cards no-print">
        {!pilot || !said || !plan ? (
          <Loading what="pilot" />
        ) : plan.mayStart ? (
          <>
            <Plan organizationId={organizationId} plan={plan} />
            <Ready organizationId={organizationId} ready={pilot.ready} />
            <Scorecard
              organizationId={organizationId}
              company={d.org.name}
              pilot={pilot}
              heard={heard}
            />
            <Feedback organizationId={organizationId} card={card} said={said} />
            <Teams organizationId={organizationId} heard={passed && heard.liked ? heard : null} />
          </>
        ) : (
          <Notice title="The pilot starts when they say yes">
            Send them their page first. When they press yes there, this opens by itself. You can
            also write down their answer at the top.{" "}
            <Link className="link" href={orgHref(organizationId, "outreach#page")}>
              Open their page
            </Link>
          </Notice>
        )}
      </div>
      <Proposal data={d} />
    </>
  );
}

function HistoryTab({ d }: { d: Data }) {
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
        <FieldNotes organizationId={d.org._id} />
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
                    {e.actor.startsWith("system")
                      ? "Research workflow"
                      : e.actor.startsWith("customer")
                        ? "The customer"
                        : "Person"}
                    , {formatTimestamp(e.at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No stage changes yet.</p>
          )}
        </Section>
        {d.approvals.length ? (
          <Section id="decisions" title="Outreach decisions" tone="panel">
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
          </Section>
        ) : null}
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
  const asked = get("tab");
  const tab = TABS.find(([k]) => k === asked)?.[0] ?? RENAMED[asked] ?? "fit";
  const count: Partial<Record<(typeof TABS)[number][0], number>> = {
    evidence: d.claims.length,
    match: d.opportunities.length,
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
              Fit<strong className="num">{Math.round(o.coverage)}% covered</strong>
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
              <Link className="btn" href={orgHref(o._id, "history")}>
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
      <CustomerSteps data={d} />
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
        {tab === "fit" ? (
          <FitTab d={d} />
        ) : tab === "evidence" ? (
          <Evidence d={d} />
        ) : tab === "match" ? (
          <MatchTab d={d} />
        ) : tab === "pilot" ? (
          <PilotTab d={d} />
        ) : tab === "outreach" ? (
          <OutreachTab d={d} />
        ) : (
          <HistoryTab d={d} />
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
