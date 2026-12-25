"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import {
  activeTotal,
  type DimensionSetting,
  type StrategySettings,
  sameSettings,
  validateSettings,
} from "../../domain/qualification/config";
import { DIMENSION_LABELS, DIMENSION_ORDER } from "../../domain/qualification/policy";
import { DIMENSION_CRITERIA, DIMENSION_SUMMARY } from "../../domain/qualification/status";
import type { DimensionKey } from "../../domain/qualification/types";
import styles from "./QualificationStrategyEditor.module.css";
import { Badge, Notice, Spinner } from "./ui";

/** The saved strategy as the backend reports it (convex/qualificationStrategy.ts `active`). */
export type StrategyEditorState = {
  revision: number;
  settings: StrategySettings;
  defaults: StrategySettings;
  policyKey: string;
  isDefault: boolean;
  canEdit: boolean;
};

type Draft = Record<DimensionKey, { enabled: boolean; weight: string }>;

const toDraft = (s: StrategySettings): Draft =>
  Object.fromEntries(
    DIMENSION_ORDER.map((k) => [k, { enabled: s[k].enabled, weight: String(s[k].weight) }]),
  ) as Draft;

/** Parses the typed weights. Returns null when any weight is not a whole number, never repairs it. */
function parseDraft(d: Draft): StrategySettings | null {
  const out: Partial<Record<DimensionKey, DimensionSetting>> = {};
  for (const k of DIMENSION_ORDER) {
    const text = d[k].weight.trim();
    if (!/^\d{1,3}$/.test(text)) return null;
    out[k] = { enabled: d[k].enabled, weight: Number(text) };
  }
  return out as StrategySettings;
}

const isStale = (e: unknown) => e instanceof Error && e.message.includes("stale_revision");

export function QualificationStrategyEditor({
  state,
  onSave,
  onReset,
}: {
  /** undefined = loading. */
  state: StrategyEditorState | undefined;
  /** Throw to report a failure; a message containing "stale_revision" is shown as a conflict. */
  onSave: (settings: StrategySettings, expectedRevision: number) => Promise<void>;
  onReset: (expectedRevision: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [base, setBase] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);

  const revision = state?.revision ?? null;
  const dirtyNow =
    state && draft
      ? (() => {
          const p = parseDraft(draft);
          return p === null || !sameSettings(p, state.settings);
        })()
      : false;

  // Follow the saved strategy. A newer revision replaces a clean draft; over unsaved edits it is a conflict.
  useEffect(() => {
    if (!state || revision === null) return;
    if (draft === null || base === null) {
      setDraft(toDraft(state.settings));
      setBase(revision);
    } else if (revision !== base) {
      if (dirtyNow) setConflict(true);
      else {
        setDraft(toDraft(state.settings));
        setBase(revision);
      }
    }
  }, [state, revision, draft, base, dirtyNow]);

  if (!state || !draft || base === null) {
    return (
      <p className="muted" role="status">
        Loading qualification strategy…
      </p>
    );
  }

  const parsed = parseDraft(draft);
  const validation = parsed ? validateSettings(parsed) : null;
  const total = parsed
    ? activeTotal(parsed)
    : DIMENSION_ORDER.reduce(
        (n, k) => n + (draft[k].enabled ? Number(draft[k].weight) || 0 : 0),
        0,
      );
  const problem = parsed
    ? validation && !validation.ok
      ? (validation.errors[0] ?? "Invalid strategy.")
      : null
    : "Weights must be whole numbers from 0 to 100.";
  const valid = problem === null;
  const editable = state.canEdit && !busy;
  const atDefaults = sameSettings(state.settings, state.defaults);

  const set = (k: DimensionKey, patch: Partial<{ enabled: boolean; weight: string }>) => {
    setSaved(null);
    setError(null);
    setDraft({ ...draft, [k]: { ...draft[k], ...patch } });
  };
  const loadLatest = () => {
    setDraft(toDraft(state.settings));
    setBase(state.revision);
    setConflict(false);
    setError(null);
  };
  const run = async (fn: () => Promise<void>, ok: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      ok();
    } catch (e) {
      if (isStale(e)) setConflict(true);
      else setError(e instanceof Error ? e.message : "Could not save the strategy.");
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    parsed &&
    valid &&
    run(
      () => onSave(parsed, base),
      () => setSaved(base + 1),
    );
  const reset = () => {
    if (atDefaults) {
      setDraft(toDraft(state.defaults));
      setSaved(null);
      return;
    }
    // Show the defaults at once so the incoming revision is not mistaken for a conflicting edit.
    setDraft(toDraft(state.defaults));
    return run(
      () => onReset(base),
      () => setSaved(base + 1),
    );
  };

  return (
    <section className={styles.editor} aria-label="Qualification strategy">
      <header className={styles.head}>
        <div>
          <h3>Qualification strategy</h3>
          <p className="muted">
            {state.revision === 0
              ? "Default weights"
              : `Revision ${state.revision}${state.isDefault ? " (default weights)" : ""}`}{" "}
            <span className={styles.tech}>
              · policy <span className="mono">{state.policyKey}</span>
            </span>
            {state.canEdit ? "" : " · Only admins can change this"}
          </p>
        </div>
        <Badge tone={valid ? "success" : "error"}>
          <span className="num" data-testid="strategy-total">
            Active total {total} / 100
          </span>
        </Badge>
      </header>

      <ul className={styles.list}>
        {DIMENSION_ORDER.map((k) => {
          const row = draft[k];
          const c = DIMENSION_CRITERIA[k];
          const id = `qs-${k}`;
          return (
            <li key={k} className={styles.row} data-disabled={row.enabled ? undefined : ""}>
              <div className={styles.rowMain}>
                <label className={styles.toggle} htmlFor={`${id}-on`}>
                  <input
                    id={`${id}-on`}
                    type="checkbox"
                    checked={row.enabled}
                    disabled={!editable}
                    onChange={(e) => set(k, { enabled: e.target.checked })}
                    aria-label={`${DIMENSION_LABELS[k]} enabled`}
                  />
                </label>
                <div className={styles.name}>
                  <strong>{DIMENSION_LABELS[k]}</strong>
                  <span className="muted">
                    {row.enabled
                      ? DIMENSION_SUMMARY[k]
                      : "Disabled: not scored and not counted in coverage. The weight is kept."}
                  </span>
                </div>
                <label className={styles.weight} htmlFor={`${id}-w`}>
                  <input
                    id={`${id}-w`}
                    inputMode="numeric"
                    value={row.weight}
                    disabled={!editable}
                    aria-label={`${DIMENSION_LABELS[k]} weight (percent)`}
                    aria-invalid={!/^\d{1,3}$/.test(row.weight.trim())}
                    onChange={(e) => set(k, { weight: e.target.value })}
                  />
                  <span aria-hidden>%</span>
                </label>
              </div>
              <details className={styles.criteria}>
                <summary>
                  Scoring criteria
                  <ChevronDown size={14} aria-hidden />
                </summary>
                <dl>
                  <dt>Strong · 100</dt>
                  <dd>{c.strong}</dd>
                  <dt>Moderate · 50</dt>
                  <dd>{c.moderate}</dd>
                  <dt>Not met · 0</dt>
                  <dd>{c.notMet}</dd>
                  <dt>Unknown</dt>
                  <dd>{c.unknown} Excluded from the score, never zero.</dd>
                </dl>
              </details>
            </li>
          );
        })}
      </ul>

      {!valid && dirtyNow ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}
      {conflict ? (
        <Notice tone="warning" title="This strategy changed">
          Someone saved a newer revision. Load it to continue; your unsaved edits will be discarded.
          <div className={styles.actions}>
            <button type="button" className="btn" onClick={loadLatest}>
              Load latest
            </button>
          </div>
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error" title="Not saved">
          {error}
        </Notice>
      ) : null}
      {saved !== null && !dirtyNow ? (
        <p className="muted" role="status">
          Saved. Scores now use revision {saved}.
        </p>
      ) : null}

      {state.canEdit ? (
        <footer className={styles.actions}>
          {dirtyNow ? <span className={styles.unsaved}>Unsaved changes</span> : null}
          <button
            type="button"
            className="btn"
            disabled={busy || (atDefaults && !dirtyNow)}
            onClick={reset}
          >
            Reset defaults
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !dirtyNow || !valid || conflict}
            onClick={save}
          >
            {busy ? (
              <>
                <Spinner />
                Saving…
              </>
            ) : (
              "Save strategy"
            )}
          </button>
        </footer>
      ) : null}
    </section>
  );
}
