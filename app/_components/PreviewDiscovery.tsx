"use client";

import { useState } from "react";
import { researchFreshness } from "../../domain/discovery/freshness";
import {
  canDecide,
  type Decision,
  type ReviewState,
  stateAfter,
} from "../../domain/discovery/review";
import { type Candidate, selectBatch } from "../../domain/discovery/select";
import { DEFAULT_STRATEGY, STRATEGY_VERSION, type Strategy } from "../../domain/discovery/strategy";
import type { BatchView, DiscoveryRowView, InboxView } from "../../domain/discovery/view";
import {
  DEFAULT_POLICY_KEY,
  DEFAULT_SETTINGS,
  policyKeyOf,
  type StrategySettings,
  sameSettings,
} from "../../domain/qualification/config";
import { restrictionsOf } from "../../domain/research/availability";
import type { DirectoryRow } from "../_lib/view";
import { DiscoveryView } from "./DiscoveryView";
import {
  QualificationStrategyEditor,
  type StrategyEditorState,
} from "./QualificationStrategyEditor";

/**
 * Read-only fixture preview of Discovery: the same pure selection engine over the sanitized fixture
 * organizations, with review state held in memory only. Nothing is saved and no backend is called.
 */
export function PreviewDiscovery({
  rows,
  budget,
}: {
  rows: DirectoryRow[];
  budget: {
    limitMicros: number;
    spentMicros: number;
    reservedMicros: number;
    reservePerRunMicros: number;
    realRunsStarted: number;
    realRunsLimit: number;
  };
}) {
  const restrictions = restrictionsOf(budget, budget.reservePerRunMicros);
  const remainingMicros = Math.max(
    0,
    budget.limitMicros - budget.spentMicros - budget.reservedMicros,
  );
  const [strategy, setStrategy] = useState<Strategy>(DEFAULT_STRATEGY);
  // In-memory stand-in for the saved strategy; the signed-in page reads and writes the backend instead.
  const [qs, setQs] = useState<StrategyEditorState>({
    revision: 0,
    settings: DEFAULT_SETTINGS,
    defaults: DEFAULT_SETTINGS,
    policyKey: DEFAULT_POLICY_KEY,
    isDefault: true,
    canEdit: true,
  });
  const commit = async (settings: StrategySettings, expected: number) => {
    if (expected !== qs.revision) throw new Error("stale_revision: preview strategy changed.");
    if (sameSettings(settings, qs.settings)) return;
    setQs({
      ...qs,
      revision: qs.revision + 1,
      settings,
      policyKey: await policyKeyOf(settings),
      isDefault: sameSettings(settings, DEFAULT_SETTINGS),
    });
  };
  const [reviews, setReviews] = useState<
    Record<string, { state: ReviewState; reasonCode: string | null }>
  >({});
  const [batches, setBatches] = useState<
    { view: BatchView; items: ReturnType<typeof selectBatch>["items"]; at: number }[]
  >([]);
  const now = () => Date.now();

  const candidates = (): Candidate[] => {
    const seen = new Set(batches.flatMap((b) => b.items.map((i) => i.key)));
    return rows.map((r) => ({
      key: r.key,
      externalId: r.externalId,
      name: r.name,
      rosterStatus: r.rosterStatus,
      states: r.states,
      track: r.track,
      q: r.q,
      research: r.research
        ? { lastCompletedAt: 1, lastAttemptAt: 1, lastAttemptStatus: "completed" }
        : { lastCompletedAt: null, lastAttemptAt: null, lastAttemptStatus: null },
      review: reviews[r.key]?.state ?? "new",
      reviewChangedAt: null,
      surfacedBefore: seen.has(r.key),
      followUpSurfaced: false,
    }));
  };

  const byKey = new Map(rows.map((r) => [r.key, r]));
  const view = (key: string): DiscoveryRowView | null => {
    const r = byKey.get(key);
    if (!r) return null;
    const latest = [...batches].reverse().find((b) => b.items.some((i) => i.key === key));
    const item = latest?.items.find((i) => i.key === key);
    return {
      key,
      externalId: r.externalId,
      name: r.name,
      states: r.states,
      track: r.track,
      review: {
        state: reviews[key]?.state ?? "new",
        changedAt: null,
        reasonCode: reviews[key]?.reasonCode ?? null,
      },
      item:
        item && latest
          ? {
              batchId: latest.view.id,
              batchAt: latest.at,
              rank: item.rank,
              category: item.category,
              rationale: item.rationale,
              unknowns: item.unknowns,
              snapshot: item.snapshot,
            }
          : null,
      current: {
        observedFit: r.q.observedFit,
        coverage: r.q.coverage,
        research: r.research ?? null,
        freshness: researchFreshness(
          r.research
            ? { lastCompletedAt: now(), lastAttemptAt: now(), lastAttemptStatus: "completed" }
            : { lastCompletedAt: null, lastAttemptAt: null, lastAttemptStatus: null },
          now(),
        ),
        nAb: r.q.scale.nAb,
        earnedSharedSavings: r.q.financial === "earned_payments" ? r.q.earnSaveLoss : null,
      },
    };
  };

  const keys = new Set<string>([
    ...batches.flatMap((b) => b.items.map((i) => i.key)),
    ...Object.keys(reviews),
  ]);
  const inboxRows = [...keys].map(view).filter((x): x is DiscoveryRowView => x !== null);
  const counts: Record<ReviewState, number> = { new: 0, escalated: 0, saved: 0, dismissed: 0 };
  for (const r of inboxRows) counts[r.review.state] += 1;
  const inbox: InboxView = {
    counts,
    rows: inboxRows,
    latestBatch: batches.at(-1)?.view ?? null,
    batches: [...batches].reverse().map((b) => b.view),
    truncated: false,
  };

  return (
    <DiscoveryView
      accountsBase="/dev-preview"
      inbox={inbox}
      strategy={strategy}
      onStrategy={setStrategy}
      qualificationEditor={
        <QualificationStrategyEditor
          state={qs}
          onSave={commit}
          onReset={(expected) => commit(DEFAULT_SETTINGS, expected)}
        />
      }
      previewNote="Fixture data from the sanitized CMS sample. Runs and review decisions live in this page only and are not saved; research dates are not shown. Qualification strategy edits are not applied to the fixture scores."
      gate={{
        canStart: restrictions.length === 0,
        reason: restrictions[0]?.code.replaceAll("_", " ") ?? null,
        restrictions,
        remainingMicros,
        reservePerRunMicros: budget.reservePerRunMicros,
        realRunsStarted: budget.realRunsStarted,
        realRunsLimit: budget.realRunsLimit,
      }}
      orgHref={(r) => `/dev-preview/prospects/${r.externalId}`}
      onRun={async () => {
        const result = selectBatch(candidates(), strategy, now());
        const at = now();
        setBatches([
          ...batches,
          {
            at,
            items: result.items,
            view: {
              id: `preview-${batches.length + 1}`,
              createdAt: at,
              strategy,
              strategyVersion: STRATEGY_VERSION,
              policyVersion: DEFAULT_POLICY_KEY,
              requested: result.requested,
              resultCount: result.items.length,
              allocation: result.allocation,
              filled: result.filled,
              redistributed: result.redistributed,
              eligible: result.eligible,
              matchingStrategy: result.matchingStrategy,
              notes: result.notes,
              sources: [],
            },
          },
        ]);
        return null;
      }}
      onReview={async (row, d: Decision, reasonCode) => {
        const from = reviews[row.key]?.state ?? "new";
        if (!canDecide(from, d))
          throw new Error(`A ${from} account cannot be set to ${stateAfter(d)}.`);
        setReviews({
          ...reviews,
          [row.key]: { state: stateAfter(d), reasonCode: reasonCode ?? null },
        });
      }}
    />
  );
}
