"use client";

import { ExternalLink, Handshake, Network } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { AssociationType, Strength } from "../../domain/network/types";
import { ASSOCIATION_TYPES, EDGE_NOTE_MAX, STRENGTHS } from "../../domain/network/types";
import { safeHttpUrl } from "../_lib/format";
import {
  ASSOCIATION_LABEL,
  CLASS_LABEL,
  connectionTruncationText,
  countHint,
  freshnessText,
  type IntrosViewData,
  introState,
  isStaleAt,
  type NetworkPermissions,
  type NetworkPerson,
  type PathEdgeView,
  type PathView,
  PROVENANCE_LABEL,
  type SimilarPerson,
  STRENGTH_HELP,
  STRENGTH_LABEL,
  truncationText,
  valleyText,
  whyRecommended,
} from "../_lib/introsView";
import { DeletePersonPanel, type DeleteReason } from "./DeletePersonPanel";
import styles from "./IntroductionsSection.module.css";
import { Drawer, KpiStrip, Section } from "./kit";
import { RowMenu } from "./RowMenu";
import { Badge, EmptyState, Notice, Spinner } from "./ui";

export type ConnectionInput = {
  aId: string;
  bId: string;
  kind: "relationship" | "association";
  strength?: Strength;
  associationType?: AssociationType;
  evidenceUrl?: string;
  note?: string;
};

export type AddPersonResult =
  | { kind: "error"; message: string }
  | { kind: "added"; existing: boolean }
  | { kind: "similar"; candidates: SimilarPerson[] };

/** Network operations. Absent in the fixture preview, where every submit is disabled. Each returns an error message or null. */
export type IntroActions = {
  perms: NetworkPermissions;
  addMember(name: string, profileUrl?: string): Promise<string | null>;
  /** With no `descriptor`, a same-name person makes this return `similar` and nothing is created. */
  addIntermediary(name: string, profileUrl?: string, descriptor?: string): Promise<AddPersonResult>;
  addConnection(input: ConnectionInput): Promise<string | null>;
  replace(edgeId: string, strength: Strength, note?: string): Promise<string | null>;
  end(edgeId: string): Promise<string | null>;
  confirm(edgeId: string): Promise<string | null>;
  /** Admin only: permanently deletes a person (for example a Beacon member) and their connections. */
  deletePerson(professionalId: string, reason: DeleteReason): Promise<string | null>;
  /** Admin, synthetic ACO only. */
  loadSynthetic?: () => Promise<string | null>;
};

type Panel =
  | { kind: "evidence"; pathKey: string }
  | { kind: "end"; edge: PathEdgeView }
  | { kind: "addPerson" }
  | { kind: "addConnection"; from?: string }
  | { kind: "delete"; id: string; name: string };

const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const PREVIEW_NOTE = "Saving needs the signed-in workspace.";

/** Runs one action, tracking progress and an inline error. */
function useRun() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<string | null>, onOk?: () => void) => {
    setBusy(true);
    setError(null);
    const message = await fn();
    setBusy(false);
    if (message) setError(message);
    else onOk?.();
  };
  return { busy, error, run };
}

export function IntroductionsSection({
  data,
  actions,
  preview = false,
}: {
  data: IntrosViewData;
  actions?: IntroActions | undefined;
  preview?: boolean;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  /** Last saved change, one per section so each mutation is announced once, next to where it was made. */
  const [pathFlash, setPathFlash] = useState<string | null>(null);
  const [netFlash, setNetFlash] = useState<string | null>(null);
  const state = introState(data);
  const supported = data.paths.filter((p) => p.class !== "potential");
  const potential = data.paths.filter((p) => p.class === "potential");
  const open =
    panel?.kind === "evidence" ? data.paths.find((p) => p.pathKey === panel.pathKey) : null;
  const close = () => setPanel(null);
  const perms = actions?.perms;
  // The fixture preview shows the real controls with saving disabled; a signed-in synthetic ACO is fixed data.
  const editable = preview || (!data.synthetic && perms?.canEdit === true);
  const canDelete = !preview && perms?.canAddMember === true && !data.synthetic;
  const stalePaths = data.paths.filter((p) => p.stale).length;
  const reasons = truncationText(data.truncatedReasons);
  const valley = valleyText(data);
  const afterSave = (message: string) => {
    setPathFlash(message);
    close();
  };

  return (
    <>
      <Section
        title="Introduction paths"
        icon={<Handshake size={22} aria-hidden />}
        id="introductions"
        tone="panel"
      >
        <div className={styles.intro}>
          <p className={styles.scope}>
            <Badge tone="accent">This account</Badge>
            <span className="muted">
              Ranked paths from Beacon members to this account's verified decision-makers.
            </span>
          </p>
          <KpiStrip
            label="Introduction path summary"
            items={[
              {
                value: data.counts.direct,
                label: "Direct",
                hint: countHint("Beacon member knows them", data.truncated),
              },
              {
                value: data.counts.oneIntermediary,
                label: "Through one person",
                hint: countHint("Via someone outside Beacon", data.truncated),
              },
              {
                value: data.counts.potential,
                label: "Potential",
                hint: countHint("Association only, not a relationship", data.truncated),
              },
            ]}
          />
          <p className={styles.valley}>
            <Badge>{valley.badge}</Badge>
            <span className="muted">{valley.detail}</span>
          </p>
          {data.truncated ? (
            <Notice tone="warning" title="Partial search">
              Not everything was searched: {reasons.join("; ")}. The paths shown may be incomplete,
              and a missing path does not mean none exists.
            </Notice>
          ) : null}
          {state.kind === "paths" && stalePaths === data.paths.length ? (
            <Notice tone="warning" title="All of these paths are stale">
              Every tie shown was last confirmed over 18 months ago. Re-confirm a tie before relying
              on it.
            </Notice>
          ) : null}
          <Flash message={pathFlash} onDismiss={() => setPathFlash(null)} />
          <States data={data} state={state} actions={actions} />
          {supported.length > 0 ? (
            <div className={styles.group}>
              <h3>Supported relationships ({supported.length})</h3>
              <PathList
                label="Supported relationship paths"
                paths={supported}
                now={data.now}
                onOpen={(k) => setPanel({ kind: "evidence", pathKey: k })}
              />
            </div>
          ) : null}
          {potential.length > 0 ? (
            <div className={`${styles.group} ${styles.potential}`}>
              <h3>Potential introductions ({potential.length})</h3>
              <p className={styles.groupNote}>
                A documented association links the intermediary and the decision-maker. It is not a
                relationship and is ranked after every supported relationship.
              </p>
              <PathList
                label="Potential introduction paths"
                paths={potential}
                now={data.now}
                onOpen={(k) => setPanel({ kind: "evidence", pathKey: k })}
              />
            </div>
          ) : null}
        </div>
      </Section>

      <NetworkSection
        data={data}
        actions={actions}
        preview={preview}
        editable={editable}
        canDelete={canDelete}
        flash={netFlash}
        setFlash={setNetFlash}
        onAddPerson={() => setPanel({ kind: "addPerson" })}
        onAddConnection={(from) => setPanel({ kind: "addConnection", ...(from ? { from } : {}) })}
        onDelete={(p) => setPanel({ kind: "delete", ...p })}
        onEnd={(edge) => setPanel({ kind: "end", edge })}
      />

      <Drawer
        open={open !== null && open !== undefined}
        onClose={close}
        title={
          open
            ? `Evidence: ${open.memberName}${open.intermediaryName ? ` via ${open.intermediaryName}` : ""} to ${open.targetName}`
            : "Evidence"
        }
      >
        {open ? (
          <PathEvidence
            path={open}
            now={data.now}
            actions={actions}
            preview={preview}
            onEnd={(edge) => setPanel({ kind: "end", edge })}
            onSaved={afterSave}
          />
        ) : null}
      </Drawer>
      <Drawer
        open={panel?.kind === "addPerson"}
        onClose={close}
        title="Add a person to the network"
      >
        {panel?.kind === "addPerson" ? (
          <AddPersonForm
            actions={actions}
            preview={preview}
            canMember={perms?.canAddMember === true || preview}
            defaultRole={data.memberCount === 0 ? "member" : "intermediary"}
            onDone={(message) => {
              if (message) setNetFlash(message);
              close();
            }}
          />
        ) : null}
      </Drawer>
      <Drawer open={panel?.kind === "addConnection"} onClose={close} title="Add a connection">
        {panel?.kind === "addConnection" ? (
          <ConnectionForm
            data={data}
            actions={actions}
            preview={preview}
            {...(panel.from ? { initialFrom: panel.from } : {})}
            onDone={(message) => {
              if (message) setNetFlash(message);
              close();
            }}
          />
        ) : null}
      </Drawer>
      <Drawer
        open={panel?.kind === "end"}
        onClose={close}
        title={panel?.kind === "end" ? "End connection?" : "End connection"}
      >
        {panel?.kind === "end" ? (
          <EndPanel
            edge={panel.edge}
            actions={actions}
            onDone={(msg) => {
              if (msg) setNetFlash(msg);
              close();
            }}
          />
        ) : null}
      </Drawer>
      <Drawer
        open={panel?.kind === "delete"}
        onClose={close}
        title={panel?.kind === "delete" ? `Delete ${panel.name}?` : "Delete"}
      >
        {panel?.kind === "delete" ? (
          <DeletePersonPanel
            name={panel.name}
            onCancel={close}
            onConfirm={async (reason) => {
              const message = (await actions?.deletePerson(panel.id, reason)) ?? null;
              if (message === null) {
                setNetFlash(
                  `Deleted ${panel.name}. Their details and connections were removed; only hashed suppression keys and an audit entry remain.`,
                );
                close();
              }
              return message;
            }}
          />
        ) : null}
      </Drawer>
    </>
  );
}

/**
 * Workspace-wide network: the people and connections every account's paths are built from. Lists are on
 * the page; forms for adding, editing and deleting open in drawers. Data is the backend's
 * (`listNetworkPeople`, `listConnections`); nothing is counted or ranked here.
 */
function NetworkSection({
  data,
  actions,
  preview,
  editable,
  canDelete,
  flash,
  setFlash,
  onAddPerson,
  onAddConnection,
  onDelete,
  onEnd,
}: {
  data: IntrosViewData;
  actions: IntroActions | undefined;
  preview: boolean;
  editable: boolean;
  canDelete: boolean;
  flash: string | null;
  setFlash: (message: string | null) => void;
  onAddPerson: () => void;
  onAddConnection: (from?: string) => void;
  onDelete: (p: { id: string; name: string }) => void;
  onEnd: (edge: PathEdgeView) => void;
}) {
  const members = data.network?.members ?? [];
  const intermediaries = (data.network?.people ?? []).filter((p) => p.intermediary === true);
  const c = data.connections;
  return (
    <Section
      title="Professional network"
      icon={<Network size={22} aria-hidden />}
      id="network"
      tone="panel"
      action={
        editable ? (
          <span className={styles.sectionActions}>
            <button type="button" className="btn btn-sm" onClick={onAddPerson}>
              Add person
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onAddConnection()}>
              Add connection
            </button>
          </span>
        ) : undefined
      }
    >
      <div className={styles.intro}>
        <p className={styles.scope}>
          <Badge>Workspace-wide</Badge>
          <span className="muted">
            {data.synthetic
              ? "Fictional people and connections for this demonstration."
              : "Shared by every account. These people and connections are not specific to this account."}
          </span>
        </p>
        <KpiStrip
          label="Network summary"
          items={[
            { value: members.length, label: "Beacon members" },
            { value: intermediaries.length, label: "Intermediaries" },
            { value: c?.total ?? 0, label: "Connections", hint: "Active, any strength" },
          ]}
        />
        {data.network?.truncated ? (
          <Notice tone="warning" title="Partial list">
            Not every person could be listed. This list is incomplete.
          </Notice>
        ) : null}
        <Flash message={flash} onDismiss={() => setFlash(null)} />
        {preview && !data.synthetic ? (
          <p className={styles.help}>
            Preview: adding and changing people needs the signed-in workspace.
          </p>
        ) : null}
        {!editable ? (
          <p className={styles.help}>
            {data.synthetic
              ? "Synthetic scenario: its people and connections are fixed test data."
              : "Your role can view the network but not change it."}
          </p>
        ) : null}

        <div className={styles.pair}>
          <div className={styles.group}>
            <h3>Beacon members ({members.length})</h3>
            {members.length === 0 ? (
              <p className="muted">No Beacon members have been added.</p>
            ) : (
              <ul className={styles.memberList} aria-label="Beacon members">
                {members.map((m) => (
                  <NetworkPersonRow
                    key={m.id}
                    p={m}
                    roleLabel="Beacon member"
                    profileUrl={m.profileUrl}
                    onConnect={editable ? () => onAddConnection(m.id) : null}
                    onDelete={canDelete ? () => onDelete({ id: m.id, name: m.label }) : null}
                  />
                ))}
              </ul>
            )}
          </div>
          <div className={styles.group}>
            <h3>Intermediaries ({intermediaries.length})</h3>
            {intermediaries.length === 0 ? (
              <p className="muted">No intermediaries have been added.</p>
            ) : (
              <ul className={styles.memberList} aria-label="Intermediaries">
                {intermediaries.map((m) => (
                  <NetworkPersonRow
                    key={m.id}
                    p={m}
                    roleLabel="Intermediary"
                    profileUrl={null}
                    onConnect={editable ? () => onAddConnection(m.id) : null}
                    onDelete={canDelete ? () => onDelete({ id: m.id, name: m.label }) : null}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className={styles.group}>
          <h3>Connections ({c?.total ?? 0})</h3>
          {c?.truncated ? (
            <Notice tone="warning" title="Partial list">
              This list is incomplete: {connectionTruncationText(c.truncatedReasons).join("; ")}. A
              connection that is not shown may still exist.
            </Notice>
          ) : null}
          {c === null ? (
            <p className="muted">Connections are not loaded in this view.</p>
          ) : c.items.length === 0 ? (
            <p className="muted">
              No connections recorded. A relationship means two people know each other; a documented
              association is a public fact linking them and is not a relationship.
            </p>
          ) : (
            <ul className={styles.edges} aria-label="Recorded connections">
              {c.items.map((e) => (
                <EdgeItem
                  key={e.edgeId}
                  e={e}
                  now={data.now}
                  actions={actions}
                  preview={preview}
                  onEnd={() => onEnd(e)}
                  onSaved={setFlash}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </Section>
  );
}

function NetworkPersonRow({
  p,
  roleLabel,
  profileUrl,
  onConnect,
  onDelete,
}: {
  p: NetworkPerson;
  roleLabel: string;
  profileUrl: string | null;
  onConnect: (() => void) | null;
  onDelete: (() => void) | null;
}) {
  const href = profileUrl ? safeHttpUrl(profileUrl) : null;
  const items = [
    ...(onConnect ? [{ label: "Add connection", onSelect: onConnect }] : []),
    ...(onDelete ? [{ label: "Delete person…", onSelect: onDelete }] : []),
  ];
  return (
    <li className={styles.personRow}>
      <span className={styles.personMain}>
        <strong>{p.label}</strong>
        <Badge>{roleLabel}</Badge>
      </span>
      <span className={styles.meta}>
        Added {dateOf(p.addedAt)}
        {href ? (
          <>
            {" · "}
            <a href={href} target="_blank" rel="noopener noreferrer nofollow">
              profile <ExternalLink size={11} aria-hidden />
            </a>
          </>
        ) : null}
      </span>
      <RowMenu label={`Actions for ${p.label}`} items={items} />
    </li>
  );
}

function States({
  data,
  state,
  actions,
}: {
  data: IntrosViewData;
  state: ReturnType<typeof introState>;
  actions: IntroActions | undefined;
}) {
  const { busy, error, run } = useRun();
  if (state.kind === "paths") return null;
  if (state.kind === "empty_network") {
    const canLoad = data.synthetic && actions?.loadSynthetic && actions.perms.canAddMember;
    return (
      <EmptyState
        title="No Beacon members yet"
        icon={<Handshake size={36} strokeWidth={1.5} />}
        action={
          canLoad ? (
            <>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => run(() => actions.loadSynthetic?.() ?? Promise.resolve(null))}
              >
                {busy ? <Spinner /> : null}Load synthetic scenario
              </button>
              {error ? <p role="alert">{error}</p> : null}
            </>
          ) : undefined
        }
      >
        {data.synthetic
          ? "Load the labelled synthetic scenario to see how introduction paths are derived and ranked."
          : "Add the Beacon people whose connections should count. An administrator adds members; then connections to decision-makers and intermediaries can be recorded."}
      </EmptyState>
    );
  }
  if (state.kind === "no_targets") {
    return (
      <EmptyState title="No verified decision-makers to reach yet">
        Introduction paths are shown only for verified leaders and relevant stakeholders. People who
        are unverified, or whose evidence is over 12 months old, are not used.
      </EmptyState>
    );
  }
  return (
    <EmptyState title="No introduction path found">
      {data.truncated
        ? "None was found in the part of the network that was searched, which was incomplete. "
        : `Searched the recorded connections of ${data.memberCount} Beacon member${data.memberCount === 1 ? "" : "s"}. `}
      No path is not evidence that nobody knows this person: it only means no connection has been
      recorded yet.
    </EmptyState>
  );
}

function PathList({
  label,
  paths,
  now,
  onOpen,
}: {
  label: string;
  paths: PathView[];
  now: number;
  onOpen: (pathKey: string) => void;
}) {
  return (
    <ul className={styles.list} aria-label={label}>
      {paths.map((p) => (
        <PathCard key={p.pathKey} p={p} now={now} onOpen={() => onOpen(p.pathKey)} />
      ))}
    </ul>
  );
}

function PathCard({ p, now, onOpen }: { p: PathView; now: number; onOpen: () => void }) {
  const first = p.edges[0];
  return (
    <li className={styles.card}>
      <div className={styles.cardHead}>
        <strong>{p.targetName}</strong>
        <span className="muted">{p.targetTitle}</span>
        <Badge tone={p.class === "potential" ? "neutral" : "accent"}>{CLASS_LABEL[p.class]}</Badge>
        <Badge
          tone={
            p.class === "potential" ? "neutral" : p.weakest === "strong" ? "success" : "neutral"
          }
        >
          {p.class === "potential"
            ? `Member tie: ${STRENGTH_LABEL[p.weakest].toLowerCase()}`
            : `${STRENGTH_LABEL[p.weakest]} tie`}
        </Badge>
        {p.stale ? <Badge tone="warning">Stale</Badge> : null}
      </div>
      <ol className={styles.chain} aria-label="Path participants">
        <li>
          <span>{p.memberName}</span>
          <span className={styles.role}>Beacon member</span>
        </li>
        {p.intermediaryName ? (
          <li>
            <span>{p.intermediaryName}</span>
            <span className={styles.role}>Intermediary</span>
          </li>
        ) : null}
        <li>
          <span>{p.targetName}</span>
          <span className={styles.role}>Decision-maker</span>
        </li>
      </ol>
      <div className={styles.cardFoot}>
        <p className={styles.meta}>
          {freshnessText(p, now)}
          {first ? ` Source: ${PROVENANCE_LABEL(first.provider, first.basis)}.` : ""}
        </p>
        <button
          type="button"
          className="btn btn-sm"
          aria-label={`View evidence: ${p.memberName}${p.intermediaryName ? ` via ${p.intermediaryName}` : ""} to ${p.targetName}`}
          onClick={onOpen}
        >
          View evidence
        </button>
      </div>
    </li>
  );
}

function PathEvidence({
  path,
  now,
  actions,
  preview,
  onEnd,
  onSaved,
}: {
  path: PathView;
  now: number;
  actions: IntroActions | undefined;
  preview: boolean;
  onEnd: (edge: PathEdgeView) => void;
  onSaved: (message: string) => void;
}) {
  return (
    <div className={styles.intro}>
      <p className={styles.why}>{whyRecommended(path)}</p>
      <ul className={styles.edges} aria-label="Connections on this path">
        {path.edges.map((e) => (
          <EdgeItem
            key={e.edgeId}
            e={e}
            now={now}
            actions={actions}
            preview={preview}
            onEnd={() => onEnd(e)}
            onSaved={onSaved}
            expanded
          />
        ))}
      </ul>
    </div>
  );
}

function EdgeItem({
  e,
  now,
  actions,
  preview,
  onEnd,
  onSaved,
  expanded = false,
}: {
  e: PathEdgeView;
  now: number;
  actions: IntroActions | undefined;
  preview: boolean;
  onEnd: () => void;
  onSaved: (message: string) => void;
  /** Evidence drawer: show provenance, dates and notes without an extra click. */
  expanded?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [strength, setStrength] = useState<Strength>(e.strength ?? "connected");
  const [note, setNote] = useState("");
  const { busy, error, run } = useRun();
  const href = e.evidenceUrl ? safeHttpUrl(e.evidenceUrl) : null;
  const manual = e.provider === "manual";
  const perms = actions?.perms;
  const canChange = manual && e.kind === "relationship" && perms?.canEdit === true;
  return (
    <li className={styles.edge}>
      <div className={styles.edgeHead}>
        <strong>
          {e.fromName} and {e.toName}
        </strong>
        {e.kind === "relationship" ? (
          <Badge tone={e.strength === "strong" ? "success" : "neutral"}>
            {e.strength ? `${STRENGTH_LABEL[e.strength]} relationship` : "Relationship"}
          </Badge>
        ) : (
          <Badge>
            Association: {e.associationType ? ASSOCIATION_LABEL[e.associationType] : "documented"}{" "}
            (not a relationship)
          </Badge>
        )}
        {e.confirmed ? <Badge tone="success">Reviewer confirmed</Badge> : null}
        {isStaleAt(e.lastConfirmedAt, now) ? <Badge tone="warning">Stale</Badge> : null}
      </div>
      <details className={styles.edgeDetails} open={expanded}>
        <summary>Details · confirmed {dateOf(e.lastConfirmedAt)}</summary>
        <p className={styles.meta}>
          {PROVENANCE_LABEL(e.provider, e.basis)} · last confirmed {dateOf(e.lastConfirmedAt)}
        </p>
        {e.note ? <p className={styles.why}>Note: {e.note}</p> : null}
        {href ? (
          <p className={styles.meta}>
            <a href={href} target="_blank" rel="noopener noreferrer nofollow">
              {new URL(href).hostname} <ExternalLink size={11} aria-hidden />
            </a>
          </p>
        ) : (
          <p className={styles.meta}>No source link recorded.</p>
        )}
      </details>
      {!manual && !preview ? (
        <p className={styles.meta}>Synthetic and imported connections cannot be edited here.</p>
      ) : null}
      {actions && manual && !editing ? (
        <div className="actions">
          {canChange ? (
            <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
              Change strength
            </button>
          ) : null}
          {perms?.canConfirm ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() =>
                run(
                  () => actions.confirm(e.edgeId),
                  () => {
                    onSaved(
                      `Confirmed: the connection between ${e.fromName} and ${e.toName} is still current.`,
                    );
                  },
                )
              }
            >
              {busy ? <Spinner /> : null}Confirm still current
            </button>
          ) : null}
          {perms?.canEdit ? (
            <button type="button" className="btn btn-sm" onClick={onEnd}>
              End connection
            </button>
          ) : null}
        </div>
      ) : null}
      {editing && actions ? (
        <form
          className={styles.form}
          onSubmit={(ev) => {
            ev.preventDefault();
            void run(
              () => actions.replace(e.edgeId, strength, note.trim() === "" ? undefined : note),
              () => {
                setEditing(false);
                onSaved(
                  `Changed: the connection between ${e.fromName} and ${e.toName} was replaced with a ${STRENGTH_LABEL[strength].toLowerCase()} one. The earlier record is kept as ended.`,
                );
              },
            );
          }}
        >
          <StrengthSelect value={strength} onChange={setStrength} perms={actions.perms} />
          <label>
            Note or source for this change (optional, {EDGE_NOTE_MAX} characters)
            <textarea
              value={note}
              onChange={(x) => setNote(x.target.value)}
              maxLength={EDGE_NOTE_MAX}
            />
          </label>
          <p className={styles.help}>
            The current connection is ended and a new one with this strength is recorded together,
            so the history is kept.
          </p>
          <div className="actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? <Spinner /> : null}Save change
            </button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      {error ? (
        <Notice tone="warning" title="Not saved">
          {error}
        </Notice>
      ) : null}
    </li>
  );
}

function StrengthSelect({
  value,
  onChange,
  perms,
}: {
  value: Strength;
  onChange: (s: Strength) => void;
  perms: NetworkPermissions | undefined;
}) {
  return (
    <label>
      Strength of the relationship
      <select value={value} onChange={(e) => onChange(e.target.value as Strength)}>
        {STRENGTHS.map((s) => (
          <option key={s} value={s} disabled={s === "strong" && perms?.canRecordStrong !== true}>
            {STRENGTH_LABEL[s]}
            {s === "strong" && perms?.canRecordStrong !== true ? " (admin or reviewer only)" : ""}
          </option>
        ))}
      </select>
      <span className={styles.help}>{STRENGTH_HELP[value]}</span>
    </label>
  );
}

function EndPanel({
  edge,
  actions,
  onDone,
}: {
  edge: PathEdgeView;
  actions: IntroActions | undefined;
  /** Called with the confirmation text when ended, or with null when cancelled. */
  onDone: (message: string | null) => void;
}) {
  const { busy, error, run } = useRun();
  return (
    <div className={styles.intro}>
      <p>
        The connection between {edge.fromName} and {edge.toName} will stop counting toward
        introduction paths. It stays in the record as ended, and this is logged in the audit log.
      </p>
      {error ? (
        <Notice tone="warning" title="Not ended">
          {error}
        </Notice>
      ) : null}
      <div className="actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            run(
              () => actions?.end(edge.edgeId) ?? Promise.resolve(null),
              () =>
                onDone(
                  `Ended: the connection between ${edge.fromName} and ${edge.toName} no longer counts toward introduction paths. It stays in the record as ended.`,
                ),
            )
          }
        >
          {busy ? <Spinner /> : null}End connection
        </button>
        <button type="button" className="btn" onClick={() => onDone(null)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Flash({ message, onDismiss }: { message: string | null; onDismiss: () => void }) {
  // The live region stays mounted so a screen reader announces each new message.
  return (
    <div role="status" aria-live="polite" className={message ? styles.flash : undefined}>
      {message ? (
        <>
          <span>{message}</span>
          <button type="button" className="btn btn-sm" onClick={onDismiss}>
            Dismiss
          </button>
        </>
      ) : null}
    </div>
  );
}

type PersonRole = "member" | "intermediary";

function AddPersonForm({
  actions,
  preview,
  canMember,
  defaultRole,
  onDone,
}: {
  actions: IntroActions | undefined;
  preview: boolean;
  canMember: boolean;
  defaultRole: PersonRole;
  onDone: (message: string | null) => void;
}) {
  const [role, setRole] = useState<PersonRole>(canMember ? defaultRole : "intermediary");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [descriptor, setDescriptor] = useState("");
  const [similar, setSimilar] = useState<SimilarPerson[] | null>(null);
  const [distinct, setDistinct] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const { busy, error, run } = useRun();
  const similarRef = useRef<HTMLLegendElement>(null);
  // Move focus to the choice so a keyboard or screen reader user lands on the decision, not the form.
  useEffect(() => {
    if (similar) similarRef.current?.focus();
  }, [similar]);
  const reset = () => {
    setName("");
    setUrl("");
    setDescriptor("");
    setSimilar(null);
    setDistinct(false);
  };
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setLocalError(null);
    const clean = name.trim();
    // A cheap check before the round trip; the server still enforces every rule.
    if (clean.split(/\s+/).length < 2) {
      setLocalError("Enter a first and last name.");
      return;
    }
    const link = url.trim() === "" ? undefined : url.trim();
    if (role === "member") {
      await run(
        () => actions?.addMember(clean, link) ?? Promise.resolve(PREVIEW_NOTE),
        () => {
          reset();
          onDone(`Added ${clean} as a Beacon member.`);
        },
      );
      return;
    }
    const d = distinct ? descriptor.trim() : undefined;
    await run(async () => {
      const result = (await actions?.addIntermediary(clean, link, d)) ?? {
        kind: "error" as const,
        message: PREVIEW_NOTE,
      };
      if (result.kind === "similar") {
        setSimilar(result.candidates);
        return null;
      }
      if (result.kind === "error") return result.message;
      reset();
      onDone(
        result.existing
          ? `${clean} was already known (same profile link), so no duplicate was created.`
          : `Added ${clean}${d ? ` (${d})` : ""} as an intermediary. They can now be chosen when you add a connection.`,
      );
      return null;
    });
  };
  return (
    <form className={styles.form} onSubmit={submit} aria-label="Add a person">
      <div hidden={similar !== null} className={styles.form}>
        <label>
          Role
          <select value={role} onChange={(e) => setRole(e.target.value as PersonRole)}>
            <option value="intermediary">Intermediary: outside Beacon</option>
            <option value="member" disabled={!canMember}>
              Beacon member{canMember ? "" : " (admin only)"}
            </option>
          </select>
        </label>
        <p className={styles.help}>
          {role === "member"
            ? "Beacon staff whose professional connections count. Up to 50."
            : "Someone outside Beacon who knows a Beacon member and a decision-maker."}{" "}
          Use their name and, if you have it, a public professional profile link. Do not enter
          contact details.
        </p>
        <label>
          Name (first and last)
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        </label>
        <label>
          Public profile link (optional)
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            inputMode="url"
            placeholder="https://"
          />
        </label>
      </div>
      {similar ? (
        <fieldset className={styles.similar}>
          <legend ref={similarRef} tabIndex={-1} className={styles.help}>
            People named {name.trim()}
          </legend>
          <Notice tone="warning" title="Someone with this name already exists">
            Nothing was added. People are never merged by name alone, so choose: use the existing
            person, or confirm this is a different individual.
          </Notice>
          <ul className={styles.memberList}>
            {similar.map((c) => (
              <li key={c.id} className={styles.personRow}>
                <span className={styles.personMain}>
                  <strong>
                    {c.name}
                    {c.descriptor ? ` (${c.descriptor})` : ""}
                  </strong>
                  <Badge>{c.role === "beacon_member" ? "Beacon member" : "Intermediary"}</Badge>
                </span>
                <span className={styles.meta}>
                  Added {dateOf(c.addedAt)} · {c.connections === 20 ? "20+" : c.connections} active
                  connection{c.connections === 1 ? "" : "s"} ·{" "}
                  {c.hasProfileLink ? "has a profile link" : "no profile link"}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`Use existing ${c.name}${c.descriptor ? ` (${c.descriptor})` : ""}`}
                  onClick={() => {
                    reset();
                    onDone(
                      `Using the existing ${c.name}${c.descriptor ? ` (${c.descriptor})` : ""}. Nothing new was added; choose them when you add a connection.`,
                    );
                  }}
                >
                  Use this person
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-sm" onClick={() => setSimilar(null)}>
            Back to the form
          </button>
          {distinct ? (
            <label>
              How is this person different? (2 to 80 characters, for example employer and role)
              <input
                value={descriptor}
                onChange={(e) => setDescriptor(e.target.value)}
                required
                minLength={2}
                maxLength={80}
              />
            </label>
          ) : (
            <button type="button" className="btn btn-sm" onClick={() => setDistinct(true)}>
              This is a different person
            </button>
          )}
        </fieldset>
      ) : null}
      {preview ? <p className={styles.help}>{PREVIEW_NOTE}</p> : null}
      {localError || error ? (
        <Notice tone="warning" title="Not added">
          {localError ?? error}
        </Notice>
      ) : null}
      <div className="actions">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || preview || (similar !== null && !distinct)}
        >
          {busy ? <Spinner /> : null}
          {distinct
            ? "Add as a different person"
            : `Add ${role === "member" ? "Beacon member" : "intermediary"}`}
        </button>
        <button type="button" className="btn" onClick={() => onDone(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ConnectionForm({
  data,
  actions,
  preview,
  initialFrom,
  onDone,
}: {
  data: IntrosViewData;
  actions: IntroActions | undefined;
  preview: boolean;
  /** Pre-selects the first person when the form is opened from a person's menu. */
  initialFrom?: string;
  /** Called with the confirmation text after a save, or null when cancelled. */
  onDone: (message: string | null) => void;
}) {
  const members = data.network?.members ?? [];
  const people = data.network?.people ?? [];
  const [kind, setKind] = useState<"relationship" | "association">("relationship");
  const [aId, setA] = useState(initialFrom ?? "");
  const [bId, setB] = useState("");
  const [strength, setStrength] = useState<Strength>("connected");
  const [assocType, setAssocType] = useState<AssociationType>(ASSOCIATION_TYPES[0]);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const { busy, error, run } = useRun();
  const same = aId !== "" && aId === bId;
  const options = (
    <>
      <option value="">Choose a person</option>
      <optgroup label="Beacon members">
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="Other people">
        {people.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </optgroup>
    </>
  );
  return (
    <form
      className={styles.form}
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!actions || same) return;
        void run(
          () =>
            actions.addConnection({
              aId,
              bId,
              kind,
              ...(kind === "relationship" ? { strength } : { associationType: assocType }),
              ...(url.trim() ? { evidenceUrl: url.trim() } : {}),
              ...(note.trim() ? { note: note.trim() } : {}),
            }),
          () => {
            const label = (id: string) =>
              [...members, ...people].find((m) => m.id === id)?.label ?? "the person";
            onDone(
              `Saved: ${
                kind === "relationship"
                  ? `${STRENGTH_LABEL[strength].toLowerCase()} relationship`
                  : `documented association (${ASSOCIATION_LABEL[assocType]})`
              } between ${label(aId)} and ${label(bId)}.`,
            );
          },
        );
      }}
    >
      <label>
        Type of connection
        <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="relationship">Relationship: they know each other</option>
          <option value="association">Documented association: not a relationship</option>
        </select>
      </label>
      <label>
        First person
        <select value={aId} onChange={(e) => setA(e.target.value)} required>
          {options}
        </select>
      </label>
      <label>
        Second person
        <select value={bId} onChange={(e) => setB(e.target.value)} required>
          {options}
        </select>
      </label>
      {same ? <p role="alert">Choose two different people.</p> : null}
      {data.network?.truncated ? (
        <p className={styles.help}>
          The list of people is partial. Add the person you need as an intermediary.
        </p>
      ) : null}
      {kind === "relationship" ? (
        <StrengthSelect value={strength} onChange={setStrength} perms={actions?.perms} />
      ) : (
        <label>
          What the source documents
          <select
            value={assocType}
            onChange={(e) => setAssocType(e.target.value as AssociationType)}
          >
            {ASSOCIATION_TYPES.map((t) => (
              <option key={t} value={t}>
                {ASSOCIATION_LABEL[t][0]?.toUpperCase()}
                {ASSOCIATION_LABEL[t].slice(1)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {kind === "association" ? "Source link (https, required)" : "Source link (optional)"}
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          inputMode="url"
          placeholder="https://"
          required={kind === "association"}
        />
      </label>
      <label>
        {strength === "strong" && kind === "relationship"
          ? `Note or source (at least 20 characters, up to ${EDGE_NOTE_MAX})`
          : `Note (optional, up to ${EDGE_NOTE_MAX} characters)`}
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={EDGE_NOTE_MAX}
          required={strength === "strong" && kind === "relationship" && url.trim() === ""}
        />
      </label>
      <p className={styles.help}>
        Do not enter email addresses or phone numbers. Introduction paths are ranked from what is
        recorded here; recording a tie does not mean anyone has agreed to introduce.
      </p>
      {preview ? <p className={styles.help}>{PREVIEW_NOTE}</p> : null}
      {error ? (
        <Notice tone="warning" title="Not saved">
          {error}
        </Notice>
      ) : null}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={busy || preview || same}>
          {busy ? <Spinner /> : null}Save connection
        </button>
        <button type="button" className="btn" onClick={() => onDone(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
