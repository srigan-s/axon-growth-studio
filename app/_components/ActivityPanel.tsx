import {
  Activity,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Coins,
  FilePenLine,
  FlaskConical,
  History,
  Info,
  ShieldCheck,
  ShieldX,
  Sparkles,
  Timer,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { usd } from "../../domain/research/budget";
import { VERIFICATION_LABEL } from "../../domain/research/verification";
import { formatTimestamp } from "../_lib/format";
import type {
  ActivityApproval,
  ActivityView,
  OrgRef,
  OutreachData,
  ResearchRunView,
} from "../_lib/view";
import styles from "./ActivityPanel.module.css";
import { ApprovalBadge } from "./OutreachPanel";
import { Badge } from "./ui";

const NA = <span className="muted">Not recorded</span>;
const num = (v: number | undefined | null) =>
  v === undefined || v === null ? NA : v.toLocaleString("en-US");

function duration(start: number | null, end: number | null) {
  if (start === null || end === null) return NA;
  const s = Math.max(0, Math.round((end - start) / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

const STATUS_LABEL = {
  running: "Running",
  completed: "Completed",
  inconclusive: "Inconclusive",
  failed: "Failed",
} as const;

function ActivityInfo({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <>
      <button
        type="button"
        className={styles.infoButton}
        popoverTarget={id}
        aria-label={label}
        title={label}
      >
        <Info size={16} aria-hidden />
      </button>
      <section
        id={id}
        className={styles.infoPanel}
        aria-label={label}
        popover="auto"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the information panel.
        tabIndex={0}
      >
        {children}
      </section>
    </>
  );
}

export function latestActivityApprovals(approvals: ActivityApproval[]) {
  const latest = new Map<string, ActivityApproval>();
  for (const approval of approvals) {
    if (!approval.organizationId) continue;
    const previous = latest.get(approval.organizationId);
    if (!previous || approval.approvedAt > previous.approvedAt) {
      latest.set(approval.organizationId, approval);
    }
  }
  return latest;
}

const APPROVAL_TAGS = {
  current: { label: "Current approval", tone: "success" },
  historical: { label: "Historical", tone: "neutral" },
  stale: { label: "Historical · Re-approval needed", tone: "warning" },
  unavailable: { label: "Current status unavailable", tone: "neutral" },
} as const;

/** Observability over persisted records only. A missing measurement renders as "Not recorded", never as zero. */
export function ActivityPanel({
  data,
  orgHref,
  showOrg,
  reevaluation,
  approval,
  approvalsByOrg,
}: {
  data: ActivityView;
  orgHref: (o: OrgRef) => string;
  showOrg: boolean;
  /** Organization tab only: qualification re-evaluation details for the Research runs disclosure. */
  reevaluation?: ReactNode;
  /** Organization tab only: the current approval state, so history reads as history. */
  approval?: OutreachData["approval"] | undefined;
  /** Global page only: authoritative approval states for organizations with a possible current grant. */
  approvalsByOrg?: Record<string, OutreachData["approval"]>;
}) {
  const link = (o: OrgRef) => (
    <Link className="org-link" href={orgHref(o)}>
      {o.name}
    </Link>
  );
  const completed = data.runs.filter((r) => r.status === "completed").length;
  const notCompleted = data.runs.filter(
    (r) => r.status === "inconclusive" || r.status === "failed",
  ).length;
  const timed = data.runs.filter((r) => r.startedAt !== null && r.completedAt !== null);
  const avgSec =
    timed.length === 0
      ? null
      : Math.round(
          timed.reduce((n, r) => n + ((r.completedAt as number) - (r.startedAt as number)), 0) /
            timed.length /
            1000,
        );
  const researchSpend = data.runs.reduce((n, r) => n + r.costMicros, 0);
  const outreachSpend = data.drafts.reduce(
    (n, d) => n + (d.source === "model" ? d.costMicros : 0),
    0,
  );
  const checkTotals: Record<string, number> = {};
  for (const r of data.runs)
    for (const [k, n] of Object.entries(r.checks ?? {})) checkTotals[k] = (checkTotals[k] ?? 0) + n;
  const checkRuns = data.runs.filter((r) => r.checks).length;

  const currentApprovalId = approval?.state === "approved" ? approval.approvalId : undefined;
  const latestApprovals = latestActivityApprovals(data.approvals);
  const approvalTag = (event: ActivityApproval): keyof typeof APPROVAL_TAGS | null => {
    if (!showOrg) {
      if (event.id === currentApprovalId && event.revokedAt === null) return "current";
      return approval ? "historical" : null;
    }
    if (event.revokedAt !== null) return "historical";
    if (!event.organizationId) return "unavailable";
    const current = approvalsByOrg?.[event.organizationId];
    if (current?.state === "approved" && current.approvalId === event.id) return "current";
    if (current?.state === "stale" && current.approvalId === event.id) return "stale";
    if (!current && latestApprovals.get(event.organizationId)?.id === event.id)
      return "unavailable";
    return "historical";
  };
  const events = [
    ...data.drafts.map((d) => ({
      at: d.createdAt,
      key: `d-${d.id}`,
      tone: "acc",
      icon: d.source === "human_edit" ? FilePenLine : Sparkles,
      org: d,
      title: showOrg
        ? `Draft ${d.source === "human_edit" ? "edited" : "generated"} · v${d.version}`
        : `Draft version ${d.version}`,
      meta: showOrg
        ? d.model
        : d.source === "human_edit"
          ? "Human edit"
          : `Model draft · ${d.model ?? "model"}`,
      cost: d.source === "model" ? usd(d.costMicros) : null,
      tag: null,
    })),
    ...data.approvals.flatMap((a) => [
      {
        at: a.approvedAt,
        key: `a-${a.id}`,
        tone: "ok",
        icon: ShieldCheck,
        org: a,
        title: "Approval granted",
        meta: showOrg ? null : "By a reviewer",
        cost: null,
        tag: approvalTag(a),
      },
      ...(a.revokedAt
        ? [
            {
              at: a.revokedAt,
              key: `r-${a.id}`,
              tone: "warn",
              icon: ShieldX,
              org: a,
              title: "Approval revoked",
              meta: showOrg ? null : "By a reviewer",
              cost: null,
              tag: showOrg || approval ? ("historical" as const) : null,
            },
          ]
        : []),
    ]),
  ].sort((x, y) => y.at - x.at);

  const timedRuns = `${timed.length} timed run${timed.length === 1 ? "" : "s"}`;
  const outreachCost = usd(outreachSpend);
  const showAverageDuration = !showOrg || avgSec !== null;
  const metrics = [
    {
      icon: CheckCircle2,
      value: completed,
      label: "Completed runs",
    },
    {
      icon: CircleAlert,
      value: notCompleted,
      label: "Inconclusive or failed",
    },
    {
      icon: Timer,
      value:
        avgSec === null
          ? "Not recorded"
          : avgSec >= 60
            ? `${Math.floor(avgSec / 60)}m ${avgSec % 60}s`
            : `${avgSec}s`,
      label: "Average duration",
      hint: timed.length ? `Across ${timedRuns}` : undefined,
    },
    {
      icon: Coins,
      value: usd(researchSpend),
      label: "Research spend",
    },
  ].filter(({ icon }) => showAverageDuration || icon !== Timer);
  const runNotes = (
    <>
      <p className="muted">
        From stored run records. Estimated cost is the reservation held before the run; settled cost
        is what the provider usage billed. “Not recorded” means the telemetry was not captured,
        which is different from zero.
      </p>
      {checkRuns > 0 ? (
        <p className="muted">
          Evidence validation across {checkRuns} run{checkRuns === 1 ? "" : "s"} with recorded
          checks:{" "}
          {Object.entries(checkTotals)
            .map(
              ([k, n]) => `${n} × ${VERIFICATION_LABEL[k as keyof typeof VERIFICATION_LABEL] ?? k}`,
            )
            .join(" · ")}
          . Excerpt found shows the page says it; it does not prove the claim.
        </p>
      ) : null}
    </>
  );
  return (
    <div className={`stack act ${styles.activity}${showOrg ? ` ${styles.globalActivity}` : ""}`}>
      <ul
        className={styles.metrics}
        data-metric-count={metrics.length}
        aria-label={showOrg ? "Agent activity summary" : "Account activity summary"}
      >
        {metrics.map(({ icon: Icon, label, value, hint }) => (
          <li className="ov-kpi" key={label}>
            <span className="ov-kpi-main">
              <Icon size={32} strokeWidth={1.75} aria-hidden />
              <span
                className={`ov-kpi-value num${label === "Average duration" && avgSec === null ? ` ${styles.missingValue}` : ""}`}
              >
                {value}
              </span>
            </span>
            <span className="ov-kpi-label">{label}</span>
            {showOrg && hint ? <span className={styles.metricHint}>{hint}</span> : null}
          </li>
        ))}
      </ul>
      <div className="act-grid">
        <section className="card act-card" aria-labelledby="runs-h" id="runs">
          <div className="act-head">
            <h2 id="runs-h">
              {showOrg ? (
                <Activity size={22} aria-hidden />
              ) : (
                <FlaskConical size={22} aria-hidden />
              )}{" "}
              Research runs
            </h2>
            <span className="muted num">{data.runs.length}</span>
            <ActivityInfo
              id="runs-info"
              label={showOrg ? "Research run details" : "Research run and qualification details"}
            >
              {reevaluation}
              <h3>Run telemetry</h3>
              <p className="muted">
                {timed.length === 0
                  ? "No run has both start and end times."
                  : `Average duration uses ${timedRuns}.`}
              </p>
              {runNotes}
            </ActivityInfo>
          </div>
          {data.runs.length === 0 ? (
            <p className="muted">No research runs yet.</p>
          ) : (
            <>
              <div className="run-head" aria-hidden>
                <span>Run</span>
                <span>Status</span>
                <span>Duration</span>
                <span>Findings</span>
                <span>Cost</span>
                <span />
              </div>
              <ul className="queue">
                {data.runs.map((r) => (
                  <li key={r.id} className="run">
                    <details>
                      <summary className="run-sum">
                        <span className="qrow-main">
                          <span className="qrow-title">{showOrg ? r.name : "Research run"}</span>
                          <span className="sub num">
                            {r.startedAt
                              ? formatTimestamp(r.startedAt)
                              : r.completedAt
                                ? formatTimestamp(r.completedAt)
                                : "Time not recorded"}
                          </span>
                        </span>
                        <span className="run-status">
                          <Badge
                            tone={
                              r.status === "completed"
                                ? "success"
                                : r.status === "failed"
                                  ? "error"
                                  : "neutral"
                            }
                          >
                            {STATUS_LABEL[r.status]}
                          </Badge>
                        </span>
                        <span className="num run-dur">
                          <span className="sr-only">Duration: </span>
                          {duration(r.startedAt, r.completedAt)}
                        </span>
                        <span className="num run-find">
                          <span className="sr-only">Findings: </span>
                          {r.findings === null ? NA : r.findings}
                        </span>
                        <span className="num run-cost">
                          <span className="sr-only">Cost: </span>
                          {usd(r.costMicros)}
                        </span>
                        <ChevronRight className={styles.runChevron} size={16} aria-hidden />
                      </summary>
                      <dl className="facts run-detail">
                        {showOrg ? (
                          <>
                            <dt>Organization</dt>
                            <dd>{link(r)}</dd>
                          </>
                        ) : null}
                        <dt>Model</dt>
                        <dd className="mono">{r.model}</dd>
                        <dt>Run ID</dt>
                        <dd className="mono">{r.id}</dd>
                        <dt>Mode</dt>
                        <dd>
                          {r.mode === "recorded" ? "Recorded live run (replayed)" : "Live run"}
                        </dd>
                        <dt>Searches / fetches</dt>
                        <dd>
                          {r.usage ? (
                            <>
                              {num(r.usage.searches)} / {num(r.usage.fetches)}
                            </>
                          ) : (
                            NA
                          )}
                        </dd>
                        <dt>Estimated (reserved)</dt>
                        <dd>{r.reservedMicros === null ? NA : usd(r.reservedMicros)}</dd>
                        <dt>Settled cost</dt>
                        <dd>{usd(r.costMicros)}</dd>
                        <dt>Findings kept / rejected</dt>
                        <dd>
                          {r.findings === null ? NA : r.findings} /{" "}
                          {r.rejected ? r.rejected.count : NA}
                          {r.rejected && r.rejected.reasons.length > 0
                            ? ` (${r.rejected.reasons.slice(0, 3).join(", ").replaceAll("_", " ")})`
                            : ""}
                        </dd>
                        <dt>Excerpt checks</dt>
                        <dd>
                          {r.checks ? (
                            <ul className="plain">
                              {Object.entries(r.checks).map(([k, n]) => (
                                <li key={k}>
                                  {n} ×{" "}
                                  {VERIFICATION_LABEL[k as keyof typeof VERIFICATION_LABEL] ?? k}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            NA
                          )}
                        </dd>
                        {r.error ? (
                          <>
                            <dt>Error</dt>
                            <dd>{r.error.replaceAll("_", " ")}</dd>
                          </>
                        ) : null}
                      </dl>
                    </details>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="card act-card" aria-labelledby="drafts-h" id="drafts">
          <div className="act-head">
            <h2 id="drafts-h">
              <History size={22} aria-hidden /> Drafts and approvals
            </h2>
            <span className="muted num">{events.length}</span>
            <ActivityInfo id="audit-info" label="Draft and approval history details">
              <p>Draft generation cost {outreachCost}.</p>
              <p>Newest first. Versions and approvals are immutable.</p>
              {showOrg ? (
                <p>
                  Approvals are recorded by reviewers. Current approval requires the approved draft
                  and its evidence to still match.
                </p>
              ) : null}
            </ActivityInfo>
          </div>
          {approval ? (
            <p className="act-current">
              <span className="act-current-label">Current approval</span>
              <ApprovalBadge approval={approval} />
              {approval.state !== "none" ? (
                <span className="sub num">{formatTimestamp(approval.approvedAt)}</span>
              ) : null}
            </p>
          ) : null}
          {events.length === 0 ? (
            <p className="muted">No drafts or approvals yet.</p>
          ) : (
            <ol className="tl tl-compact">
              {events.map(({ icon: Icon, ...e }) => {
                const tag = e.tag ? APPROVAL_TAGS[e.tag] : null;
                return (
                  <li key={e.key} className={e.tone}>
                    <span className={styles.eventIcon}>
                      <Icon size={16} aria-hidden />
                    </span>
                    {showOrg ? (
                      <>
                        <span className={styles.eventTitle}>
                          <strong>{e.title}</strong>
                          {tag ? <Badge tone={tag.tone}>{tag.label}</Badge> : null}
                        </span>
                        <span className={styles.eventContext}>
                          {link(e.org)}
                          <time className="num" dateTime={new Date(e.at).toISOString()}>
                            {formatTimestamp(e.at)}
                          </time>
                        </span>
                        {e.meta || e.cost ? (
                          <span className="sub">
                            {[e.meta, e.cost].filter(Boolean).join(" · ")}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <span className="tl-row">
                          <strong>{e.title}</strong>
                          <span className="sub num">{formatTimestamp(e.at)}</span>
                        </span>
                        <span className="sub">
                          {e.meta}
                          {e.cost ? ` · ${e.cost}` : ""}
                          {tag ? (
                            <>
                              {" · "}
                              <span className={e.tag === "historical" ? "" : "tl-current"}>
                                {tag.label}
                              </span>
                            </>
                          ) : null}
                        </span>
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

/** Shows how the strengthened policy changed what counts, from the stored run and its assessments. */
export function QualificationReevaluation({
  run,
  policyVersion,
  coverage,
}: {
  run: ResearchRunView | null;
  policyVersion: string;
  coverage: number;
}) {
  if (!run?.result || !run.assessments) return null;
  const facts = run.result.findings.filter((f) => f.kind === "fact");
  const eligible = facts.filter((f) => run.assessments?.[f.id]?.eligible).length;
  return (
    <>
      <h3>Qualification re-evaluation</h3>
      <p>
        <strong className="num">
          {eligible} of {facts.length}
        </strong>{" "}
        facts in the latest research run are eligible evidence · evidence coverage{" "}
        <strong className="num">{coverage}%</strong>
      </p>
      <p className="muted">
        Policy {policyVersion}: a fact is eligible when it is about this ACO or a participant and
        has a verified excerpt. The earlier policy counted any sourced fact ({facts.length}). The
        policy recalculates what counts toward the score using the stored research record. Approvals
        made before an evidence or policy change show as needing re-approval.
      </p>
    </>
  );
}
