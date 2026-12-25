import {
  AlertTriangle,
  ArrowRight,
  CircleCheck,
  Info,
  ListChecks,
  Mail,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatTimestamp } from "../_lib/format";
import type { OutreachData, ResearchRunView } from "../_lib/view";
import { ApprovalStateBadge } from "./ApprovalStateBadge";
import { BriefActions } from "./BriefActions";
import { BriefReport } from "./BriefReport";
import styles from "./OutreachPanel.module.css";
import { EmptyState } from "./ui";

export function ApprovalBadge({ approval }: { approval: OutreachData["approval"] }) {
  return <ApprovalStateBadge state={approval.state} />;
}

const BASIS_COPY = {
  current: "Written against current evidence",
  outdated: "Evidence changed since this version",
  unrecorded: "Evidence basis not recorded",
} as const;

function OutreachInfo({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <>
      <button
        type="button"
        className={styles.infoButton}
        popoverTarget={id}
        aria-label={label}
        title={label}
      >
        <Info size={15} aria-hidden />
      </button>
      <section className={styles.infoPanel} id={id} popover="auto" aria-label={label}>
        {children}
      </section>
    </>
  );
}

/** Eligible supporting evidence from the latest research run: real assessments only, never invented. */
export type OutreachEvidence = {
  eligible: number;
  facts: number;
  items: { id: string; statement: string }[];
};

export function outreachEvidence(run: ResearchRunView | null): OutreachEvidence | null {
  if (!run?.result || !run.assessments) return null;
  const facts = run.result.findings.filter((f) => f.kind === "fact");
  const eligible = facts.filter((f) => run.assessments?.[f.id]?.eligible);
  return {
    eligible: eligible.length,
    facts: facts.length,
    items: eligible.map((f) => ({ id: f.id, statement: f.statement })),
  };
}

export function OutreachPanel({
  data,
  externalId,
  draftSection,
  approvalControls,
  evidence,
  researchHref,
}: {
  data: OutreachData;
  externalId: string;
  /** Wraps the read-only draft so a live editor can replace it (never shown beside it). */
  draftSection?: ((readOnly: ReactNode) => ReactNode) | undefined;
  approvalControls?: ReactNode | undefined;
  evidence?: OutreachEvidence | null;
  researchHref?: string;
}) {
  const { draft, approval } = data;
  const wrap = draftSection ?? ((readOnly: ReactNode) => readOnly);
  const basis = draft?.basis;
  const needsReview = (basis && basis !== "current") || approval.state === "stale";
  return (
    <div className={`stack ${styles.outreach}`}>
      <div className="oc">
        <section className={`card oc-draft ${styles.draft}`} aria-labelledby="draft-h" id="draft">
          <div className="oc-head">
            <h2 id="draft-h">
              <Mail size={22} aria-hidden /> Outreach draft
            </h2>
            {draft ? (
              <div className={styles.draftMeta}>
                <span className="num">
                  Version {draft.version} ·{" "}
                  {draft.source === "model" ? "Model draft" : "Human edit"}
                </span>
                <OutreachInfo id="draft-info" label="Draft generation details">
                  <p>
                    {draft.source === "model"
                      ? `Written by ${draft.model ?? "a model"}`
                      : "Edited by a person"}
                  </p>
                  {basis ? <p>{BASIS_COPY[basis]}</p> : null}
                  {data.mode === "recorded" ? <p>Recorded live draft</p> : null}
                  <p>Sender and recipient are placeholders.</p>
                </OutreachInfo>
              </div>
            ) : null}
          </div>
          {data.hasResearch ? (
            wrap(
              draft ? (
                <div className="mail">
                  <div className="mail-field">
                    <span className="mail-label">Subject</span>
                    <div className="mail-subject">{draft.content.subject}</div>
                  </div>
                  <div className="mail-body">
                    {draft.content.body.split(/(?:\r?\n[ \t]*){2,}/).map((paragraph, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: Draft paragraphs are static, ordered text.
                      <p key={index}>{paragraph}</p>
                    ))}
                  </div>
                  {draft.content.discoveryQuestions.length > 0 ? (
                    <details className={styles.questionsDisclosure}>
                      <summary>
                        See more<span className="sr-only"> discovery questions</span>
                      </summary>
                      <h3 className="mini-h">Discovery questions</h3>
                      <ol className="questions">
                        {draft.content.discoveryQuestions.map((q) => (
                          <li key={q}>{q}</li>
                        ))}
                      </ol>
                    </details>
                  ) : null}
                </div>
              ) : (
                <EmptyState title="No draft yet">
                  Generate a draft from the verified findings, then edit and approve it.
                </EmptyState>
              ),
            )
          ) : (
            <EmptyState title="Research first">
              Drafts are written only from verified research findings. Run research in the Research
              tab.
            </EmptyState>
          )}
        </section>

        <aside className="oc-side" aria-label="Outreach context">
          <section className="card oc-card" aria-labelledby="approve-h" id="approve">
            <div className={`${styles.cardHeading} ${styles.approvalHeading}`}>
              <h2 id="approve-h">
                <ShieldCheck size={20} aria-hidden /> Approval
              </h2>
              {draft && approvalControls ? (
                <div className={styles.approvalActions}>{approvalControls}</div>
              ) : null}
              <ApprovalBadge approval={approval} />
              <OutreachInfo id="approval-info" label="Approval details">
                <p>
                  {approval.state === "approved"
                    ? "Approval records the draft and evidence reviewed and saves the brief. Changes to the draft or its evidence make approval stale."
                    : "Approval records the draft and evidence reviewed and saves the brief. The draft must reflect current evidence."}
                </p>
                {basis === "outdated" ? (
                  <p>The evidence or score changed after this version was written.</p>
                ) : null}
                {basis === "unrecorded" ? <p>This version predates evidence tracking.</p> : null}
                {approval.state === "stale" ? (
                  <>
                    {approval.reasons.includes("content_changed") ? (
                      <p>The draft text changed after approval.</p>
                    ) : null}
                    {approval.reasons.includes("evidence_changed") ? (
                      <p>The evidence or score changed after approval.</p>
                    ) : null}
                    <p>
                      Saving a reviewed version preserves earlier versions and approval records.
                    </p>
                  </>
                ) : null}
              </OutreachInfo>
            </div>
            {approval.state !== "none" ? (
              <p className="oc-state sub num">
                {approval.state === "approved" ? "Approved" : "Earlier approval"}{" "}
                {formatTimestamp(approval.approvedAt)}
              </p>
            ) : null}
            {needsReview ? (
              <p className={styles.warning} role="note">
                <AlertTriangle size={16} aria-hidden />
                {approval.state === "stale"
                  ? "Review the current draft and evidence before approving again."
                  : "Save a reviewed draft before approving."}
              </p>
            ) : null}
          </section>

          {data.hasResearch ? (
            <section className="card oc-card" aria-labelledby="evid-h" id="evidence">
              <div className={styles.cardHeading}>
                <h2 id="evid-h">
                  <ListChecks size={20} aria-hidden /> Eligible evidence
                </h2>
                {evidence ? (
                  <>
                    <span className="disc-count num">{evidence.eligible}</span>
                    <OutreachInfo id="evidence-info" label="Evidence eligibility details">
                      <p>
                        {evidence.eligible} of {evidence.facts} facts in the latest run concern this
                        ACO or a participant and have a verified excerpt.
                      </p>
                    </OutreachInfo>
                  </>
                ) : null}
              </div>
              {evidence === undefined || evidence === null ? (
                <p className="oc-text">Evidence assessments are not available for this run.</p>
              ) : evidence.eligible === 0 ? (
                <p className="oc-text">
                  None of the {evidence.facts} facts in the latest run qualifies as eligible
                  evidence.
                </p>
              ) : (
                // biome-ignore lint/a11y/noRedundantRoles: Safari can omit list semantics when bullets are hidden.
                <ul className="oc-evid" role="list">
                  {evidence.items.slice(0, 4).map((e) => (
                    <li key={e.id}>
                      <CircleCheck size={16} aria-hidden />
                      <span>{e.statement}</span>
                    </li>
                  ))}
                </ul>
              )}
              {researchHref ? (
                <Link className={styles.navigation} href={researchHref}>
                  <ListChecks size={16} aria-hidden /> View findings in Research{" "}
                  <ArrowRight size={16} aria-hidden />
                </Link>
              ) : null}
            </section>
          ) : null}

          {data.history && data.history.length > 0 ? (
            <section className="card oc-card" aria-labelledby="history-h" id="history">
              <h2 id="history-h">Version history</h2>
              <ol className="tl tl-compact">
                {data.history.map((h) => (
                  <li
                    key={h.version}
                    className={h.basis === "current" ? "ok" : h.basis ? "warn" : ""}
                  >
                    <span className="tl-row">
                      <strong className="num">v{h.version}</strong>
                      <span>{h.source === "human_edit" ? "Human edit" : "Model draft"}</span>
                      <span className="sub num">{formatTimestamp(h.createdAt)}</span>
                    </span>
                    {h.basis ? <span className="sub">{BASIS_COPY[h.basis]}</span> : null}
                  </li>
                ))}
              </ol>
              <p className="sub">Versions are immutable; editing saves a new version.</p>
            </section>
          ) : null}
        </aside>
      </div>

      <section className="card oc-brief" aria-labelledby="brief-h" id="brief">
        <div className="oc-head">
          <h2 id="brief-h">Discovery brief</h2>
          <BriefActions
            markdown={data.briefMarkdown}
            filename={`discovery-brief-${externalId}.md`}
          />
        </div>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-focusable (WCAG 2.1.1) */}
        <section className="report-stage" aria-label="Discovery brief preview" tabIndex={0}>
          <div className="report-page">
            <BriefReport markdown={data.briefMarkdown} />
          </div>
        </section>
        <details className="disclosure">
          <summary>Markdown source</summary>
          <textarea
            className="brief"
            readOnly
            rows={18}
            aria-label="Discovery brief (Markdown)"
            value={data.briefMarkdown}
          />
        </details>
      </section>
    </div>
  );
}
