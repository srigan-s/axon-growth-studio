"use client";

import { Info, StickyNote } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { formatDate } from "../_lib/format";
import styles from "./AccountNotes.module.css";
import { Drawer, Section } from "./kit";
import { RowMenu } from "./RowMenu";
import { Notice, Spinner } from "./ui";

export const NOTE_MAX = 2000;

export type NoteView = {
  id: string;
  body: string;
  authorName: string;
  createdAt: number;
  updatedAt: number;
  /** The author or an admin: decided by the backend, never by this component. */
  canChange: boolean;
};

type Panel =
  | { kind: "add" }
  | { kind: "edit"; note: NoteView }
  | { kind: "delete"; note: NoteView };

const day = (ms: number) => formatDate(new Date(ms).toISOString().slice(0, 10));

/**
 * Manual account notes: unverified, user-entered context. Shown on the account Overview, clearly labelled
 * as not affecting scoring. Each mutation returns an error message or null; the backend validates again.
 */
export function AccountNotes({
  notes,
  canAdd,
  onAdd,
  onUpdate,
  onRemove,
  previewNote,
}: {
  /** undefined = loading. Already ordered newest updated first by the backend. */
  notes: NoteView[] | undefined;
  canAdd: boolean;
  onAdd: (body: string) => Promise<string | null>;
  onUpdate: (id: string, body: string) => Promise<string | null>;
  onRemove: (id: string) => Promise<string | null>;
  /** Fixture preview: notes live in this page only. */
  previewNote?: string;
}) {
  const tipId = useId();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const close = () => setPanel(null);
  return (
    <Section
      title="Account notes"
      icon={<StickyNote size={22} aria-hidden />}
      id="account-notes"
      tone="panel"
      action={
        canAdd ? (
          <button type="button" className="btn btn-sm" onClick={() => setPanel({ kind: "add" })}>
            Add note
          </button>
        ) : undefined
      }
    >
      <div className={styles.notes}>
        <p className={styles.scope}>
          <span className="muted">Team context, not verified.</span>
          <span className={styles.tip}>
            <button
              type="button"
              className={styles.tipButton}
              aria-label="About account notes"
              aria-describedby={tipId}
            >
              <Info size={14} aria-hidden />
            </button>
            <span role="tooltip" id={tipId} className={styles.tipBody}>
              Written by your team and not verified. Notes never change scores, evidence coverage,
              introductions or outreach.
            </span>
          </span>
        </p>
        {previewNote ? <p className={styles.help}>{previewNote}</p> : null}
        <div role="status" aria-live="polite" className={flash ? styles.flash : undefined}>
          {flash ? (
            <>
              <span>{flash}</span>
              <button type="button" className="btn btn-sm" onClick={() => setFlash(null)}>
                Dismiss
              </button>
            </>
          ) : null}
        </div>
        {notes === undefined ? (
          <p className="muted" role="status">
            Loading notes…
          </p>
        ) : notes.length === 0 ? (
          <p className="muted">
            No notes yet.{canAdd ? "" : " Your role can read notes but not add them."}
          </p>
        ) : (
          <ul className={styles.list} aria-label="Account notes">
            {notes.map((n) => (
              <li key={n.id} className={styles.note}>
                <div className={styles.head}>
                  <strong>{n.authorName}</strong>
                  <span className={styles.meta}>
                    {n.updatedAt > n.createdAt
                      ? `Updated ${day(n.updatedAt)} · added ${day(n.createdAt)}`
                      : `Added ${day(n.createdAt)}`}
                  </span>
                  {n.canChange ? (
                    <RowMenu
                      label={`Actions for the note by ${n.authorName}, ${day(n.createdAt)}`}
                      items={[
                        { label: "Edit", onSelect: () => setPanel({ kind: "edit", note: n }) },
                        { label: "Delete…", onSelect: () => setPanel({ kind: "delete", note: n }) },
                      ]}
                    />
                  ) : null}
                </div>
                <p className={styles.body}>{n.body}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Drawer
        open={panel?.kind === "add" || panel?.kind === "edit"}
        onClose={close}
        title={panel?.kind === "edit" ? "Edit note" : "Add a note"}
      >
        {panel?.kind === "add" || panel?.kind === "edit" ? (
          <NoteForm
            initial={panel.kind === "edit" ? panel.note.body : ""}
            submitLabel={panel.kind === "edit" ? "Save changes" : "Add note"}
            onCancel={close}
            onSubmit={async (body) => {
              const message =
                panel.kind === "edit" ? await onUpdate(panel.note.id, body) : await onAdd(body);
              if (message === null) {
                setFlash(panel.kind === "edit" ? "Note updated." : "Note added.");
                close();
              }
              return message;
            }}
          />
        ) : null}
      </Drawer>
      <Drawer open={panel?.kind === "delete"} onClose={close} title="Delete note?">
        {panel?.kind === "delete" ? (
          <DeleteNote
            note={panel.note}
            onCancel={close}
            onConfirm={async () => {
              const message = await onRemove(panel.note.id);
              if (message === null) {
                setFlash("Note deleted.");
                close();
              }
              return message;
            }}
          />
        ) : null}
      </Drawer>
    </Section>
  );
}

function NoteForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: string;
  submitLabel: string;
  onSubmit: (body: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = body.trim();
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (trimmed.length === 0) {
      setError("Write something before saving.");
      return;
    }
    if (trimmed.length > NOTE_MAX) {
      setError(`Notes are limited to ${NOTE_MAX} characters.`);
      return;
    }
    setBusy(true);
    setError(null);
    const message = await onSubmit(trimmed);
    setBusy(false);
    if (message) setError(message);
  };
  return (
    <form className={styles.form} onSubmit={submit} aria-label="Note details">
      <label htmlFor="note-body">
        Note
        <textarea
          id="note-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={8}
          aria-invalid={error !== null}
          aria-describedby="note-help"
        />
      </label>
      <p id="note-help" className={styles.help}>
        Organizational context only: partnerships, what you heard on a call, your own qualification
        thinking. Do not enter email addresses, phone numbers or patient information. Plain text, up
        to {NOTE_MAX} characters.{" "}
        <span className="num" aria-live="off">
          {trimmed.length} / {NOTE_MAX}
        </span>
      </p>
      {error ? (
        <Notice tone="warning" title="Not saved">
          {error}
        </Notice>
      ) : null}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? <Spinner /> : null}
          {submitLabel}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function DeleteNote({
  note,
  onConfirm,
  onCancel,
}: {
  note: NoteView;
  onConfirm: () => Promise<string | null>;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={styles.form}>
      <p>
        This permanently deletes the note by {note.authorName} from {day(note.createdAt)}. It cannot
        be undone. Only the fact that a note was deleted is kept in the audit log, not its text.
      </p>
      {error ? (
        <Notice tone="warning" title="Not deleted">
          {error}
        </Notice>
      ) : null}
      <div className="actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const message = await onConfirm();
            setBusy(false);
            if (message) setError(message);
          }}
        >
          {busy ? <Spinner /> : null}Delete note
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
