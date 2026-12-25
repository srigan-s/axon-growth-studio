"use client";

import { useRef, useState } from "react";
import { MAX_BATCH } from "../../domain/people/credits";
import {
  type BudgetView,
  credits,
  creditsLeft,
  errorText,
  estimateTenths,
  RUN_STATUS_LABEL,
} from "../_lib/peopleView";
import { Notice, Spinner } from "./ui";

export type BatchOutcome = {
  organizationId: string;
  status: keyof typeof RUN_STATUS_LABEL;
  errorCode: string | null;
};
export type BatchResult = { outcome: BatchOutcome[] } | { error: string };

/**
 * Presentation and confirm flow for bounded decision-maker discovery (at most MAX_BATCH accounts). The
 * live page supplies `start` (the real mutation); the preview supplies a stand-in. Each account is its own
 * run with its own reservation, so one failure does not hide the others.
 */
export function BatchControls({
  selected,
  names,
  budget,
  start,
  onDone,
}: {
  selected: string[];
  names: Record<string, string>;
  budget: BudgetView;
  start: (refresh: boolean, requestKey: string) => Promise<BatchResult>;
  onDone: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [refresh, setRefresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<BatchOutcome[] | null>(null);
  const key = useRef(`ui-${crypto.randomUUID()}`);
  const cost = estimateTenths(selected.length, false);
  const left = creditsLeft(budget);
  const tooMany = selected.length > MAX_BATCH;
  const run = async () => {
    setBusy(true);
    setError(null);
    const r = await start(refresh, key.current);
    if ("error" in r) {
      setError(r.error);
    } else {
      key.current = `ui-${crypto.randomUUID()}`;
      setOutcome(r.outcome);
      onDone();
    }
    setBusy(false);
    setConfirming(false);
  };
  return (
    <>
      {confirming ? (
        <div className="actions">
          <span>
            This makes up to <strong>{selected.length}</strong> <strong>paid</strong> provider{" "}
            {selected.length === 1 ? "call" : "calls"}, two at a time. It reserves {credits(cost)}{" "}
            credits ({credits(left ?? 0)} left). Accounts searched in the last 30 days are reused at
            no charge unless refreshed. Nothing is retried automatically.
          </span>
          <label>
            <input
              type="checkbox"
              checked={refresh}
              onChange={(e) => setRefresh(e.target.checked)}
            />{" "}
            Refresh recent results
          </label>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={run}>
            {busy ? (
              <>
                <Spinner /> Starting…
              </>
            ) : (
              "Confirm and search"
            )}
          </button>
          <button type="button" className="btn" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="actions">
          <button
            type="button"
            className="btn"
            disabled={selected.length === 0 || tooMany || !budget.liveEnabled || (left ?? 0) < cost}
            onClick={() => setConfirming(true)}
          >
            Find decision-makers{selected.length > 0 ? ` (${selected.length})` : ""}
          </button>
          <span className="muted">
            {!budget.liveEnabled
              ? "Live discovery is not enabled."
              : tooMany
                ? `Select at most ${MAX_BATCH} accounts.`
                : selected.length === 0
                  ? `Select up to ${MAX_BATCH} accounts.`
                  : `${credits(left ?? 0)} credits left`}
          </span>
        </div>
      )}
      {error ? (
        <Notice tone="warning" title="The search was not started">
          {error}
        </Notice>
      ) : null}
      {outcome ? (
        <Notice tone="neutral" title="Search requested">
          <ul className="plain">
            {outcome.map((o) => (
              <li key={o.organizationId}>
                {names[o.organizationId] ?? "Account"}: {RUN_STATUS_LABEL[o.status]}
                {errorText(o.errorCode) ? `. ${errorText(o.errorCode)}` : ""}
              </li>
            ))}
          </ul>
          Results appear on each account's People & Introductions tab.
        </Notice>
      ) : null}
    </>
  );
}
