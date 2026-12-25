"use client";

import { useState } from "react";
import { Notice, Spinner } from "./ui";

export type DeleteReason = "provider_notice" | "subject_request" | "other";

const REASON_LABEL: Record<DeleteReason, string> = {
  provider_notice: "The data provider asked us to remove them",
  subject_request: "The person asked us to remove them",
  other: "Another reason",
};

/**
 * The destructive-action confirmation for deleting a person's data, shown inside the existing `Drawer`. It
 * states what is removed and what is kept, and requires an explicit acknowledgement before the button works.
 * It never takes free text: a reason code is enough for the audit record.
 */
export function DeletePersonPanel({
  name,
  onConfirm,
  onCancel,
  disabledReason,
}: {
  name: string;
  onConfirm: (reason: DeleteReason) => Promise<string | null>;
  onCancel: () => void;
  /** Set where deleting is not available (the fixture preview). */
  disabledReason?: string;
}) {
  const [reason, setReason] = useState<DeleteReason>("provider_notice");
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      style={{ display: "grid", gap: 12 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const message = await onConfirm(reason);
        setBusy(false);
        if (message) setError(message);
      }}
    >
      <p>
        <strong>This permanently deletes {name} and cannot be undone.</strong>
      </p>
      <div>
        <p>Deleted:</p>
        <ul>
          <li>their name and profile link</li>
          <li>every role and employer recorded for them, and all of their evidence</li>
          <li>every introduction connection that involves them, including ended ones</li>
        </ul>
      </div>
      <div>
        <p>Kept:</p>
        <ul>
          <li>
            hashed keys, so later searches cannot add this person again. They are not readable as a
            name, but a hash of a common name can be matched by guessing, so treat them as
            pseudonymous, not anonymous
          </li>
          <li>
            an audit record with who deleted, when, the reason code and counts, but no name or link
          </li>
        </ul>
      </div>
      <p>
        Past paid searches are not refunded and their totals do not change. Only an administrator
        can do this.
      </p>
      <label style={{ display: "grid", gap: 4 }}>
        Reason
        <select value={reason} onChange={(e) => setReason(e.target.value as DeleteReason)}>
          {(Object.keys(REASON_LABEL) as DeleteReason[]).map((r) => (
            <option key={r} value={r}>
              {REASON_LABEL[r]}
            </option>
          ))}
        </select>
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
        <input
          type="checkbox"
          checked={understood}
          onChange={(e) => setUnderstood(e.target.checked)}
        />
        I understand this cannot be undone.
      </label>
      {disabledReason ? <p className="muted">{disabledReason}</p> : null}
      {error ? (
        <Notice tone="warning" title="Not deleted">
          {error}
        </Notice>
      ) : null}
      <div className="actions">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!understood || busy || disabledReason !== undefined}
        >
          {busy ? <Spinner /> : null}Delete permanently
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
