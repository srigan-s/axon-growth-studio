"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Plus, Radar } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { DIMENSION_LABELS, DIMENSIONS } from "../../../domain/scoring";
import { human } from "../../../domain/stages";
import { StrategyConfig } from "../../../domain/strategy";
import { MODALITIES, ORG_TYPES, THERAPEUTIC_AREAS, WORKFLOWS } from "../../../domain/taxonomy";
import { STRATEGY_TEMPLATES } from "../../../domain/templates";
import { Drawer, PageHeader } from "../../_components/kit";
import { Loading, label, Select, useTask } from "../../_components/studio";
import { Badge, EmptyState, Notice } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";

type Strategy = FunctionReturnType<typeof api.strategies.list>[number];
type Draft = {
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

function Editor({ initial, onClose }: { initial: Draft; onClose: () => void }) {
  const { workspaceId } = useWorkspace();
  const save = useMutation(api.strategies.save);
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
        if (
          await run("save", async () => {
            await save({ workspaceId, ...d });
            return true;
          })
        )
          onClose();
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
      <h3>Who to include</h3>
      <p className="muted small">Leave a group empty to allow any value.</p>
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
      <details className="more">
        <summary>Countries ({c.countries.length || "any"})</summary>
        <Pick
          name="Countries"
          options={countries.map((v) => ({ value: v, label: v }))}
          value={c.countries}
          onChange={(v) => patch({ countries: v })}
        />
      </details>
      <h3>Evidence required</h3>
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
      <h3>Who to leave out</h3>
      <Pick
        name="Relationships"
        options={named(["potential_competitor", "existing_association", "out_of_scope"])}
        value={c.excludeDispositions}
        onChange={(excludeDispositions) => patch({ excludeDispositions })}
      />
      <details className="more">
        <summary>Therapeutic areas to exclude ({c.excludedAreas.length || "none"})</summary>
        <Pick
          name="Excluded areas"
          options={keys(THERAPEUTIC_AREAS)}
          value={c.excludedAreas}
          onChange={(excludedAreas) => patch({ excludedAreas })}
        />
      </details>
      <h3>How fit is weighted</h3>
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
      <h3>Batch</h3>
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
      <div className="row form-foot">
        <button type="submit" className="btn btn-primary" disabled={busy !== null || !total}>
          {busy ? "Saving…" : "Save strategy"}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

const summaryOf = (c: StrategyConfig): string[] => [
  c.orgTypes.length ? c.orgTypes.map(label).join(", ") : "Any organization type",
  c.workflows.length ? c.workflows.map(label).join(", ") : "Any workflow",
  ...(c.modalities.length ? [c.modalities.map(label).join(", ")] : []),
  ...(c.therapeuticAreas.length ? [c.therapeuticAreas.map(label).join(", ")] : []),
  `${c.batchSize} per batch, ${Math.round(c.explorationShare * 100)}% new`,
];

export default function StrategiesPage() {
  const { workspaceId } = useWorkspace();
  const rows = useQuery(api.strategies.list, { workspaceId });
  const runBatch = useMutation(api.strategies.runBatch);
  const archive = useMutation(api.strategies.archive);
  const router = useRouter();
  const { busy, run, feedback } = useTask();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [choosing, setChoosing] = useState(false);
  const blank: Draft = {
    strategyId: null,
    name: "",
    description: "",
    config: StrategyConfig.parse({}),
  };
  return (
    <>
      <PageHeader
        title="Acquisition strategies"
        sub="Each strategy describes an ideal Axon customer. A discovery batch picks the organizations that fit it best."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setChoosing(true)}>
            <Plus size={15} aria-hidden /> New strategy
          </button>
        }
      />
      {feedback}
      {!rows ? (
        <Loading what="strategies" />
      ) : rows.length ? (
        <div className="cards">
          {rows.map((s) => (
            <article className="panel strategy" key={s._id}>
              <header>
                <h2>{s.name}</h2>
                <Badge>Version {s.version}</Badge>
              </header>
              <p>{s.description}</p>
              <p className="big-stat">
                <strong className="num">{s.eligible}</strong> of {s.considered} organizations match
              </p>
              <ul className="fact-list">
                {summaryOf(s.config).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy !== null || !s.eligible}
                  onClick={async () => {
                    const id = await run(s._id, () => runBatch({ workspaceId, strategyId: s._id }));
                    if (id) router.push(`/discovery?run=${id}`);
                  }}
                >
                  <Radar size={15} aria-hidden /> {busy === s._id ? "Running…" : "Discover a batch"}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    setEdit({
                      strategyId: s._id,
                      name: s.name,
                      description: s.description,
                      config: s.config,
                    })
                  }
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy !== null}
                  onClick={() => {
                    if (confirm(`Archive "${s.name}"? Past batches are kept.`))
                      void run(
                        s._id,
                        () => archive({ workspaceId, strategyId: s._id }),
                        "Strategy archived",
                      );
                  }}
                >
                  Archive
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No strategies yet"
          action={
            <button type="button" className="btn btn-primary" onClick={() => setChoosing(true)}>
              New strategy
            </button>
          }
        >
          Start from a template and adjust it.
        </EmptyState>
      )}
      <Drawer open={choosing} onClose={() => setChoosing(false)} title="Start from">
        <ul className="choices">
          {[
            ...STRATEGY_TEMPLATES,
            {
              key: "blank",
              name: "Blank strategy",
              description: "No criteria. Every organization matches until you add some.",
              config: blank.config,
            },
          ].map((t) => (
            <li key={t.key}>
              <button
                type="button"
                onClick={() => {
                  setChoosing(false);
                  setEdit(
                    t.key === "blank"
                      ? blank
                      : {
                          strategyId: null,
                          name: t.name,
                          description: t.description,
                          config: t.config,
                        },
                  );
                }}
              >
                <strong>{t.name}</strong>
                <span>{t.description}</span>
              </button>
            </li>
          ))}
        </ul>
      </Drawer>
      <Drawer
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={edit?.strategyId ? "Edit strategy" : "New strategy"}
      >
        {edit ? (
          <Editor key={edit.strategyId ?? edit.name} initial={edit} onClose={() => setEdit(null)} />
        ) : null}
      </Drawer>
      {rows?.length ? (
        <Notice
          compact
          title="Saving an edit creates a new version. Earlier batches keep the version they used."
        />
      ) : null}
    </>
  );
}
