"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { DIMENSION_LABELS, DIMENSIONS } from "../../domain/scoring";
import { human } from "../../domain/stages";
import type { StrategyConfig } from "../../domain/strategy";
import { MODALITIES, ORG_TYPES, THERAPEUTIC_AREAS, WORKFLOWS } from "../../domain/taxonomy";
import { useTask } from "./studio";
import { useWorkspace } from "./Workspace";

type Strategy = FunctionReturnType<typeof api.strategies.list>[number];
export type StrategyDraft = {
  strategyId: Strategy["_id"] | null;
  name: string;
  description: string;
  config: StrategyConfig;
};
const keys = (xs: { key: string; label: string }[]) =>
  xs.map((x) => ({ value: x.key, label: x.label }));
const named = (xs: string[]) => xs.map((value) => ({ value, label: human(value) }));

function Pick({
  name,
  hint,
  options,
  value,
  onChange,
}: {
  name: string;
  hint?: string;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset className="pick">
      <legend>
        {name}
        {hint ? <span className="sub"> {hint}</span> : null}
      </legend>
      <div className="pick-list">
        {options.map((o) => (
          <label key={o.value}>
            <input
              type="checkbox"
              checked={value.includes(o.value)}
              onChange={(e) =>
                onChange(
                  e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value),
                )
              }
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Edits one strategy. The everyday choices are visible; the rest is folded away. */
export function StrategyEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: StrategyDraft;
  onClose: () => void;
  onSaved: (id: Strategy["_id"]) => void;
}) {
  const { workspaceId } = useWorkspace();
  const save = useMutation(api.strategies.save);
  const archive = useMutation(api.strategies.archive);
  const { busy, run, feedback } = useTask();
  const [d, setD] = useState(initial);
  const [probe, setProbe] = useState(initial.config);
  const c = d.config;
  const patch = (p: Partial<StrategyConfig>) =>
    setD((x) => ({ ...x, config: { ...x.config, ...p } }));
  useEffect(() => {
    const t = setTimeout(() => setProbe(c), 300);
    return () => clearTimeout(t);
  }, [c]);
  const preview = useQuery(api.strategies.preview, { workspaceId, config: probe });
  const orgs = useQuery(api.organizations.list, { workspaceId });
  const countries = [...new Set((orgs ?? []).flatMap((o) => o.country ?? []))].sort();
  const total = DIMENSIONS.reduce((n, k) => n + c.weights[k], 0);
  const num = (
    name: string,
    key: "minTopicWorks" | "minTools" | "minCoverage" | "batchSize",
    max: number,
    min = 0,
  ) => (
    <label className="field">
      <span>{name}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={c[key]}
        onChange={(e) =>
          patch({ [key]: Math.min(max, Math.max(min, Math.round(Number(e.target.value)))) })
        }
      />
    </label>
  );
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const id = await run("save", () => save({ workspaceId, ...d }));
        if (id) onSaved(id);
      }}
    >
      <div className="preview-bar" role="status">
        {preview === undefined ? (
          "Checking the directory…"
        ) : preview.error !== null ? (
          preview.error
        ) : (
          <>
            <strong className="num">{preview.eligible}</strong> of {preview.considered}{" "}
            organizations match.
            {preview.exclusions[0]
              ? ` Most common exclusion: ${preview.exclusions[0].reason.toLowerCase()} (${preview.exclusions[0].count}).`
              : ""}
          </>
        )}
      </div>
      {feedback}
      <label className="field">
        <span>Name</span>
        <input
          required
          maxLength={120}
          value={d.name}
          onChange={(e) => setD({ ...d, name: e.target.value })}
        />
      </label>
      <label className="field">
        <span>Who this is for</span>
        <textarea
          rows={2}
          maxLength={600}
          value={d.description}
          onChange={(e) => setD({ ...d, description: e.target.value })}
        />
      </label>
      <Pick
        name="Organization types"
        options={Object.entries(ORG_TYPES).map(([value, l]) => ({ value, label: l }))}
        value={c.orgTypes}
        onChange={(orgTypes) => patch({ orgTypes })}
      />
      <Pick
        name="Computational workflows"
        options={keys(WORKFLOWS)}
        value={c.workflows}
        onChange={(workflows) => patch({ workflows })}
      />
      <p className="muted small">Leave a group empty to allow any value.</p>
      <details className="more form-more">
        <summary>More criteria</summary>
        <Pick
          name="Modalities"
          options={keys(MODALITIES)}
          value={c.modalities}
          onChange={(modalities) => patch({ modalities })}
        />
        <Pick
          name="Therapeutic areas"
          options={keys(THERAPEUTIC_AREAS)}
          value={c.therapeuticAreas}
          onChange={(therapeuticAreas) => patch({ therapeuticAreas })}
        />
        <Pick
          name="Research output"
          hint="(publications, not headcount)"
          options={[
            { value: "small", label: "Under 100 works" },
            { value: "medium", label: "100 to 2,000" },
            { value: "large", label: "Over 2,000" },
          ]}
          value={c.sizeBands}
          onChange={(sizeBands) => patch({ sizeBands })}
        />
        <Pick
          name="Countries"
          options={countries.map((v) => ({ value: v, label: v }))}
          value={c.countries}
          onChange={(v) => patch({ countries: v })}
        />
        <div className="form-grid">
          {num("Relevant publications, at least", "minTopicWorks", 10000)}
          {num("Named tools, at least", "minTools", 30)}
          {num("Evidence coverage %, at least", "minCoverage", 100)}
        </div>
        <Pick
          name="Must have"
          options={[
            { value: "requireCapabilityMatch", label: "A documented Axon capability match" },
            { value: "requireFundingSignal", label: "A funding signal" },
            { value: "requireTimingSignal", label: "A timing signal" },
            { value: "requireClinicalProgram", label: "A registered clinical program" },
          ]}
          value={(
            [
              "requireCapabilityMatch",
              "requireFundingSignal",
              "requireTimingSignal",
              "requireClinicalProgram",
            ] as const
          ).filter((k) => c[k])}
          onChange={(v) =>
            patch({
              requireCapabilityMatch: v.includes("requireCapabilityMatch"),
              requireFundingSignal: v.includes("requireFundingSignal"),
              requireTimingSignal: v.includes("requireTimingSignal"),
              requireClinicalProgram: v.includes("requireClinicalProgram"),
            })
          }
        />
        <Pick
          name="Leave out"
          options={named(["potential_competitor", "existing_association", "out_of_scope"])}
          value={c.excludeDispositions}
          onChange={(excludeDispositions) => patch({ excludeDispositions })}
        />
        <Pick
          name="Therapeutic areas to leave out"
          options={keys(THERAPEUTIC_AREAS)}
          value={c.excludedAreas}
          onChange={(excludedAreas) => patch({ excludedAreas })}
        />
      </details>
      <details className="more form-more">
        <summary>Weights and batch size</summary>
        <div className="weights">
          {DIMENSIONS.map((k) => (
            <label key={k}>
              <span>{DIMENSION_LABELS[k]}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={c.weights[k]}
                onChange={(e) => patch({ weights: { ...c.weights, [k]: Number(e.target.value) } })}
              />
              <span className="num">{total ? Math.round((100 * c.weights[k]) / total) : 0}%</span>
            </label>
          ))}
        </div>
        <div className="form-grid">
          {num("Organizations per batch", "batchSize", 50, 1)}
          <label className="field">
            <span>New organizations: {Math.round(c.explorationShare * 100)}%</span>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={Math.round(c.explorationShare * 100)}
              onChange={(e) => patch({ explorationShare: Number(e.target.value) / 100 })}
            />
          </label>
        </div>
        <p className="muted small">
          The rest of each batch follows up on strong organizations already shown.
        </p>
      </details>
      <div className="row form-foot">
        <button type="submit" className="btn btn-primary" disabled={busy !== null || !total}>
          {busy ? "Saving…" : "Save strategy"}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        {d.strategyId ? (
          <button
            type="button"
            className="btn btn-ghost push"
            disabled={busy !== null}
            onClick={async () => {
              const strategyId = d.strategyId;
              if (!strategyId || !confirm(`Archive "${d.name}"? Past batches are kept.`)) return;
              if (
                await run("archive", async () => {
                  await archive({ workspaceId, strategyId });
                  return true;
                })
              )
                onClose();
            }}
          >
            Archive
          </button>
        ) : null}
      </div>
    </form>
  );
}
