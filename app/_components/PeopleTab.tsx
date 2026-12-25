"use client";

import {
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  MinusCircle,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { safeHttpUrl } from "../_lib/format";
import type { IntrosViewData } from "../_lib/introsView";
import {
  CLAIM_TYPE_LABEL,
  type ClaimView,
  credits,
  creditsLeft,
  discoveryState,
  ELIGIBILITY_HELP,
  ELIGIBILITY_LABEL,
  EMPTY_PEOPLE_TEXT,
  emptyPeopleKind,
  errorText,
  FRESH_DAYS,
  type PeopleViewData,
  type PersonView,
  RUN_STATUS_LABEL,
  reasonText,
  SOURCE_KIND_LABEL,
  sortPeople,
  summarizePeople,
  VERIFICATION_LABEL,
} from "../_lib/peopleView";
import { DeletePersonPanel, type DeleteReason } from "./DeletePersonPanel";
import { type IntroActions, IntroductionsSection } from "./IntroductionsSection";
import { Drawer, KpiStrip, Section } from "./kit";
import styles from "./PeopleTab.module.css";
import { RowMenu } from "./RowMenu";
import { Badge, EmptyState, Notice, Spinner } from "./ui";

/** Reviewer operations. Absent in the fixture preview, where every action is shown disabled. */
export type PeopleActions = {
  canReview: boolean;
  isAdmin: boolean;
  confirmClaim(
    claimId: string,
    input: { sourceUrl: string; rationale: string; asResponsibility: boolean },
  ): Promise<string | null>;
  setReview(
    affiliationId: string,
    state: "confirmed" | "rejected" | "unreviewed",
  ): Promise<string | null>;
  resolveConflict(professionalId: string): Promise<string | null>;
  suppress(professionalId: string): Promise<string | null>;
  /** Admin only: permanently deletes the person and their dependent records. */
  deletePerson(professionalId: string, reason: DeleteReason): Promise<string | null>;
};

const TONE = {
  verified_leadership: "success",
  relevant_stakeholder: "accent",
  candidate: "warning",
  excluded: "neutral",
} as const;

const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const STALE_MS = 365 * 24 * 3600 * 1000;

export function PeopleTab({
  data,
  controls,
  actions,
  intros,
  introActions,
  preview = false,
  previewDeleteOpen = false,
}: {
  data: PeopleViewData;
  /** Discovery buttons (live) or a disabled stand-in (preview). */
  controls: ReactNode;
  actions?: PeopleActions;
  /** Introduction paths below the decision-makers; the same component serves the workspace and the preview. */
  intros?: IntrosViewData;
  introActions?: IntroActions;
  preview?: boolean;
  /** Preview only: opens the delete confirmation for the first person so it can be reviewed. */
  previewDeleteOpen?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [suppressing, setSuppressing] = useState<PersonView | null>(null);
  const people = sortPeople(data.people);
  const [deleting, setDeleting] = useState<PersonView | null>(
    previewDeleteOpen ? (people[0] ?? null) : null,
  );
  const counts = summarizePeople(data.people);
  const state = discoveryState(data.runs, data.now);
  const left = creditsLeft(data.budget);
  const emptyText =
    EMPTY_PEOPLE_TEXT[emptyPeopleKind(state, data.budget.liveEnabled, data.syntheticOrganization)];
  const synthetic = data.syntheticOrganization || data.people.some((p) => p.origin === "synthetic");
  const selected = people.find((p) => p.affiliationId === open) ?? null;
  const act = async (fn: () => Promise<string | null>) => {
    setNote(null);
    const message = await fn();
    if (message) setNote(message);
  };

  return (
    <div className={styles.people}>
      {synthetic ? (
        <Notice tone="neutral" title="Synthetic network preview">
          Fictional test data, not Beacon's real network and not real relationships; it never mixes
          with real provider results.
          {preview
            ? " Read-only preview: nothing is saved, and searches, reviews and network edits need the signed-in workspace."
            : ""}
        </Notice>
      ) : null}
      <KpiStrip
        label="Decision-maker summary"
        items={[
          { value: counts.verified, label: "Verified leaders" },
          { value: counts.stakeholders, label: "Relevant stakeholders" },
          { value: counts.candidates, label: "Candidates", hint: "Not counted" },
          {
            value: left === null ? "Not enabled" : credits(left),
            label: preview && left !== null ? "Simulated credits left" : "Provider credits left",
            hint:
              left === null
                ? "Live discovery is off"
                : `of ${credits(data.budget.limitTenths)}${preview ? " (fixture, not real)" : ""}`,
          },
        ]}
      />
      <div className={styles.controls}>{controls}</div>
      <StatusPanel data={data} state={state} />
      <Section
        title="Decision-makers"
        icon={<Users size={22} aria-hidden />}
        id="people-table"
        tone="panel"
      >
        <p className={styles.scope}>
          <Badge tone="accent">This account</Badge>
          <span className="muted">
            Leaders, stakeholders and candidates with their evidence.
            {preview || !actions ? " Review actions need sign-in." : ""}
          </span>
        </p>
        {note ? (
          <Notice tone="warning" title="Action not completed">
            {note}
          </Notice>
        ) : null}
        {people.length === 0 ? (
          <EmptyState title={emptyText.title} icon={<UserRound size={36} strokeWidth={1.5} />}>
            {emptyText.body}
          </EmptyState>
        ) : (
          <>
            <div className={`tbl-wrap ${styles.tableView}`}>
              <table className={`tbl ${styles.table}`} aria-label="Decision-makers">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Status</th>
                    <th scope="col">Evidence</th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => (
                    <PersonRow
                      key={p.affiliationId}
                      p={p}
                      now={data.now}
                      onOpen={() => setOpen(p.affiliationId)}
                      onSuppress={() => setSuppressing(p)}
                      onDelete={() => setDeleting(p)}
                      actions={actions}
                      act={act}
                      preview={preview}
                      layout="row"
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <ul className={styles.cards} aria-label="Decision-makers">
              {people.map((p) => (
                <PersonRow
                  key={p.affiliationId}
                  p={p}
                  now={data.now}
                  onOpen={() => setOpen(p.affiliationId)}
                  onSuppress={() => setSuppressing(p)}
                  onDelete={() => setDeleting(p)}
                  actions={actions}
                  act={act}
                  preview={preview}
                  layout="card"
                />
              ))}
            </ul>
          </>
        )}
      </Section>
      {intros ? (
        <IntroductionsSection data={intros} actions={introActions} preview={preview} />
      ) : null}
      <RunHistory data={data} />
      <Drawer
        open={suppressing !== null}
        onClose={() => setSuppressing(null)}
        title={suppressing ? `Suppress ${suppressing.displayName}?` : "Suppress"}
      >
        {suppressing ? (
          <div className={styles.evidence}>
            <p>
              {suppressing.displayName} will be hidden from every view in this workspace and will
              not be added again by later searches. Only an administrator can do this, and it is
              recorded in the audit log.
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const target = suppressing;
                  setSuppressing(null);
                  void act(() => actions?.suppress(target.professionalId) ?? Promise.resolve(null));
                }}
              >
                Suppress {suppressing.displayName}
              </button>
              <button type="button" className="btn" onClick={() => setSuppressing(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </Drawer>
      <Drawer
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={deleting ? `Delete ${deleting.displayName}?` : "Delete"}
      >
        {deleting ? (
          <DeletePersonPanel
            name={deleting.displayName}
            onCancel={() => setDeleting(null)}
            {...(actions ? {} : { disabledReason: "Deleting needs the signed-in workspace." })}
            onConfirm={async (reason) => {
              const message =
                (await actions?.deletePerson(deleting.professionalId, reason)) ?? null;
              if (message === null) setDeleting(null);
              return message;
            }}
          />
        ) : null}
      </Drawer>
      <Drawer
        open={selected !== null}
        onClose={() => setOpen(null)}
        title={selected ? `Evidence: ${selected.displayName}` : "Evidence"}
      >
        {selected ? (
          <EvidenceList p={selected} now={data.now} actions={actions} act={act} preview={preview} />
        ) : null}
      </Drawer>
    </div>
  );
}

/** The confirm text before a search. Shared by the live controls and the preview so the wording is reviewed once. */
export function PaidSearchNotice({
  synthetic,
  unretrieved,
  costTenths,
}: {
  synthetic: boolean;
  unretrieved: boolean;
  costTenths: number;
}) {
  if (synthetic) return <>This uses the free synthetic fixture. No provider is called.</>;
  return (
    <>
      {unretrieved ? (
        <>
          <strong>This starts a new paid request.</strong> The earlier search was not retrieved and
          is not resumed, and its credits are not refunded.{" "}
        </>
      ) : null}
      This makes a <strong>paid</strong> provider call. It reserves {credits(costTenths)} credits
      and settles at the amount charged. If the charge cannot be confirmed, the full reservation is
      counted as spent. It is not retried automatically.
    </>
  );
}

/** Preview stand-in for the discovery buttons: the confirm step is real, starting a search is not. */
export function PreviewDiscoveryControls({
  hasResult,
  unretrieved,
}: {
  hasResult: boolean;
  unretrieved: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <div className="actions">
        <span>
          <PaidSearchNotice synthetic={false} unretrieved={unretrieved} costTenths={5} />
        </span>
        <button type="button" className="btn btn-primary" disabled>
          Confirm and search
        </button>
        <button type="button" className="btn" onClick={() => setConfirming(false)}>
          Cancel
        </button>
      </div>
    );
  }
  return (
    <div className="actions">
      <button
        type="button"
        className={hasResult || unretrieved ? "btn" : "btn btn-primary"}
        onClick={() => setConfirming(true)}
      >
        {unretrieved
          ? "Search again (new paid request)"
          : hasResult
            ? "Refresh"
            : "Find decision-makers"}
      </button>
    </div>
  );
}

function StatusPanel({
  data,
  state,
}: {
  data: PeopleViewData;
  state: ReturnType<typeof discoveryState>;
}) {
  if (!data.syntheticOrganization && !data.budget.liveEnabled && state.kind === "none") {
    return (
      <Notice tone="neutral" title="Live discovery is not enabled">
        Provider searches need a configured credit budget.
      </Notice>
    );
  }
  switch (state.kind) {
    case "none":
      return null;
    case "active":
      return (
        <Notice tone="neutral" title={RUN_STATUS_LABEL[state.run.status]}>
          <span className={styles.inline}>
            <Spinner /> Searching public sources for decision-makers. Progress is shown as a status
            only: the provider does not report a percentage.
          </span>
        </Notice>
      );
    case "fresh":
      return (
        <Notice tone="neutral" title="Showing a saved result">
          Searched {state.ageDays === 0 ? "today" : `${state.ageDays} days ago`}. Results under{" "}
          {FRESH_DAYS} days old are reused without a new charge. Refresh to search again.
        </Notice>
      );
    case "stale":
      return (
        <Notice tone="warning" title="This result is out of date">
          Last searched {state.ageDays} days ago. Refresh to search again; the previous people stay
          until a new result replaces them.
        </Notice>
      );
    case "partial":
      return (
        <Notice tone="warning" title="The provider did not return a result in time">
          The search was started but its result was not retrieved. Retrieving a saved result later
          is not available yet, so credits were counted conservatively (
          {credits(state.run.creditTenths)}). "Search again" starts a new paid request; it does not
          resume this one.
        </Notice>
      );
    case "failed":
      return (
        <Notice tone="error" title="The search failed">
          {errorText(state.run.errorCode)} Credits counted: {credits(state.run.creditTenths)}. The
          provider is not retried automatically because a retry could be charged again.
        </Notice>
      );
    case "skipped":
      return (
        <Notice tone="warning" title="The search was not run">
          {errorText(state.run.errorCode)} Nothing was charged.
        </Notice>
      );
  }
}

function PersonRow({
  p,
  now,
  onOpen,
  onSuppress,
  onDelete,
  actions,
  act,
  preview,
  layout,
}: {
  p: PersonView;
  now: number;
  onOpen: () => void;
  onSuppress: () => void;
  onDelete: () => void;
  actions: PeopleActions | undefined;
  act: (fn: () => Promise<string | null>) => Promise<void>;
  preview: boolean;
  /** `row` is the desktop table row; `card` is the stacked card used at the narrow breakpoint. */
  layout: "row" | "card";
}) {
  const claims = p.claims.length;
  const checked = p.claims.filter(
    (c) => c.verification === "verified" || c.verification === "reviewer_confirmed",
  ).length;
  const stale = p.claims.length > 0 && p.claims.every((c) => now - c.checkedAt > STALE_MS);
  const can = actions?.canReview === true;
  const identity = (
    <>
      <span className="org-link">{p.displayName}</span>
      <span className="sub">
        {p.title} · {p.employer}
      </span>
      {p.origin === "synthetic" ? <Badge tone="neutral">Synthetic</Badge> : null}
    </>
  );
  const statusEl = (
    <>
      <Badge
        tone={TONE[p.eligibility]}
        icon={
          p.eligibility === "verified_leadership" ? (
            <ShieldCheck size={12} aria-hidden />
          ) : p.eligibility === "relevant_stakeholder" ? (
            <CheckCircle2 size={12} aria-hidden />
          ) : p.eligibility === "candidate" ? (
            <CircleDashed size={12} aria-hidden />
          ) : (
            <MinusCircle size={12} aria-hidden />
          )
        }
      >
        {ELIGIBILITY_LABEL[p.eligibility]}
      </Badge>
      <span className={styles.reason} title={ELIGIBILITY_HELP[p.eligibility]}>
        {p.reasons.map(reasonText).join(" · ")}
      </span>
      {p.identityConflict ? <Badge tone="warning">Possible duplicate</Badge> : null}
      {p.reviewState !== "unreviewed" ? (
        <span className={styles.reason}>
          {p.reviewState === "confirmed" ? "Reviewer confirmed" : "Reviewer rejected"}
        </span>
      ) : null}
    </>
  );
  const evidenceEl = (
    <>
      <button
        type="button"
        className="btn btn-sm"
        onClick={onOpen}
        aria-label={`${claims === 0 ? "No claims" : `${claims} ${claims === 1 ? "claim" : "claims"}`}: view evidence for ${p.displayName}`}
      >
        {claims === 0 ? "No claims" : `${claims} ${claims === 1 ? "claim" : "claims"}`}
      </button>
      <span className={styles.reason}>
        {checked > 0 ? `${checked} checked` : "None checked"}
        {stale ? " · stale" : ""}
      </span>
    </>
  );
  const noActions = preview || !actions;
  const menuItems = [
    ...(p.reviewState === "rejected"
      ? [
          {
            label: "Restore",
            disabled: !can,
            onSelect: () =>
              void act(
                () => actions?.setReview(p.affiliationId, "unreviewed") ?? Promise.resolve(null),
              ),
          },
        ]
      : [
          {
            label: "Reject",
            disabled: !can,
            onSelect: () =>
              void act(
                () => actions?.setReview(p.affiliationId, "rejected") ?? Promise.resolve(null),
              ),
          },
        ]),
    ...(actions?.isAdmin
      ? [
          { label: "Suppress…", onSelect: onSuppress },
          { label: "Delete…", onSelect: onDelete },
        ]
      : []),
  ];
  const actionsEl = (
    <div className={styles.rowActions}>
      {p.identityConflict ? (
        <button
          type="button"
          className="btn btn-sm"
          disabled={!can}
          onClick={() =>
            act(() => actions?.resolveConflict(p.professionalId) ?? Promise.resolve(null))
          }
        >
          Resolve duplicate
        </button>
      ) : null}
      {noActions ? null : <RowMenu label={`Actions for ${p.displayName}`} items={menuItems} />}
    </div>
  );
  if (layout === "card") {
    return (
      <li className={styles.card}>
        <div className={styles.cardHead}>{identity}</div>
        <div className={styles.cardStatus}>{statusEl}</div>
        <div className={styles.cardEvidence}>{evidenceEl}</div>
        {noActions && !p.identityConflict ? null : actionsEl}
      </li>
    );
  }
  return (
    <tr>
      <td className="org-col">{identity}</td>
      <td>{statusEl}</td>
      <td>{evidenceEl}</td>
      <td className="r">{actionsEl}</td>
    </tr>
  );
}

function EvidenceList({
  p,
  now,
  actions,
  act,
  preview,
}: {
  p: PersonView;
  now: number;
  actions: PeopleActions | undefined;
  act: (fn: () => Promise<string | null>) => Promise<void>;
  preview: boolean;
}) {
  return (
    <div className={styles.evidence}>
      <p>
        <strong>{p.title}</strong> · {p.employer}
      </p>
      <p className="muted">{ELIGIBILITY_HELP[p.eligibility]}</p>
      {p.claims.length === 0 ? (
        <Notice tone="neutral" title="No claims recorded">
          The provider returned this person without a source that could be checked.
        </Notice>
      ) : (
        <ul className="plain">
          {p.claims.map((c) => (
            <ClaimItem
              key={c.claimId}
              c={c}
              now={now}
              actions={actions}
              act={act}
              preview={preview}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ClaimItem({
  c,
  now,
  actions,
  act,
  preview,
}: {
  c: ClaimView;
  now: number;
  actions: PeopleActions | undefined;
  act: (fn: () => Promise<string | null>) => Promise<void>;
  preview: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState(c.url);
  const [why, setWhy] = useState("");
  const [asRole, setAsRole] = useState(false);
  const [busy, setBusy] = useState(false);
  const href = safeHttpUrl(c.url);
  const stale = now - c.checkedAt > STALE_MS;
  const confirmable = actions?.canReview === true && c.verification !== "verified";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!actions) return;
    setBusy(true);
    await act(() =>
      actions.confirmClaim(c.claimId, { sourceUrl: url, rationale: why, asResponsibility: asRole }),
    );
    setBusy(false);
    setEditing(false);
  };
  return (
    <li className={styles.claim}>
      <div className={styles.claimHead}>
        <strong>{CLAIM_TYPE_LABEL[c.claimType]}</strong>
        <Badge
          tone={
            c.verification === "verified" || c.verification === "reviewer_confirmed"
              ? "success"
              : "neutral"
          }
        >
          {VERIFICATION_LABEL[c.verification]}
        </Badge>
        <Badge>{SOURCE_KIND_LABEL[c.sourceKind]}</Badge>
        {stale ? <Badge tone="warning">Over 12 months old</Badge> : null}
      </div>
      {c.excerpt ? (
        <figure className={styles.quote}>
          <figcaption>Excerpt from the source page</figcaption>
          <blockquote>{c.excerpt}</blockquote>
        </figure>
      ) : null}
      {c.reviewerRationale ? (
        <p className={styles.rationale}>
          <strong>Reviewer's note (not source text):</strong> {c.reviewerRationale}
        </p>
      ) : null}
      <p className="muted">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow">
            {c.domain} <ExternalLink size={11} aria-hidden />
          </a>
        ) : (
          c.domain
        )}{" "}
        · checked {dateOf(c.checkedAt)}
        {c.confirmedBy ? " · confirmed by a reviewer" : ""}
      </p>
      {confirmable && !editing ? (
        <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
          Confirm this source
        </button>
      ) : null}
      {!actions && !preview ? null : preview ? (
        <p className="muted">Review actions need sign-in.</p>
      ) : null}
      {editing ? (
        <form onSubmit={submit} className={styles.form}>
          <label>
            Source URL (https)
            <input value={url} onChange={(e) => setUrl(e.target.value)} required />
          </label>
          <label>
            What the source shows (20 to 280 characters)
            <textarea
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              minLength={20}
              maxLength={280}
              required
            />
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={asRole} onChange={(e) => setAsRole(e.target.checked)} />
            This page, published by the ACO or an official body, names this person in a role at the
            ACO
          </label>
          <div className="actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? <Spinner /> : null}Save confirmation
            </button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

function RunHistory({ data }: { data: PeopleViewData }) {
  if (data.runs.length === 0) return null;
  return (
    <details className="card disclosure">
      <summary>
        <h2>Search history</h2>
      </summary>
      <table className="kv">
        <thead className="sr-only">
          <tr>
            <th scope="col">Started</th>
            <th scope="col">Status</th>
            <th scope="col">Credits</th>
          </tr>
        </thead>
        <tbody>
          {data.runs.map((r) => (
            <tr key={r.runId}>
              <th scope="row">{dateOf(r.startedAt)}</th>
              <td>
                {RUN_STATUS_LABEL[r.status]}
                {r.counts ? ` · ${r.counts.accepted} of ${r.counts.leads} recorded` : ""}
                {errorText(r.errorCode) ? ` · ${errorText(r.errorCode)}` : ""}
              </td>
              <td className="num">
                {r.provider === "fixture" ? "Fixture, free" : credits(r.creditTenths)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
