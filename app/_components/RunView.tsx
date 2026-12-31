"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Blocks,
  Building2,
  Gauge,
  Landmark,
  type LucideIcon,
  Microscope,
  PenLine,
  RotateCcw,
  ShieldCheck,
  Square,
} from "lucide-react";
import type { CSSProperties } from "react";
import { api } from "../../convex/_generated/api";
import { modelName, RESEARCH_MODEL } from "../../domain/budget";
import { AGENTS } from "../../domain/explain";
import { human } from "../../domain/stages";
import { formatTimestamp, formatUsd } from "../_lib/format";
import { StatusBadge, useTask } from "./studio";
import { Notice } from "./ui";
import { useWorkspace } from "./Workspace";

const ICONS: Record<string, LucideIcon> = {
  organization: Building2,
  scientific: Microscope,
  commercial: Landmark,
  verification: ShieldCheck,
  fit: Gauge,
  architect: Blocks,
  outreach: PenLine,
};

export type RunData = NonNullable<FunctionReturnType<typeof api.research.forOrg>>;

function change(name: string, before: number | null, after: number | null, unit = "") {
  if (after === null) return null;
  const f = (n: number | null) => (n === null ? "unknown" : `${Math.round(n)}${unit}`);
  return `${name} ${f(before)} → ${f(after)}`;
}

/** One research run: what each agent did, step by step, with its real counts. */
export function RunView({ run }: { run: RunData }) {
  const { workspaceId } = useWorkspace();
  const cancel = useMutation(api.research.cancel);
  const retry = useMutation(api.research.retry);
  const { busy, run: task, feedback } = useTask();
  const done = run.agents.filter(
    (a) => a.status === "completed" || a.status === "awaiting_review",
  ).length;
  const changes = [
    change("Fit", run.fitBefore, run.fitAfter),
    change("Coverage", run.coverageBefore, run.coverageAfter, "%"),
  ].filter(Boolean);
  const ai = run.mode === "model";
  const model = modelName(run.agents.find((a) => a.model)?.model ?? RESEARCH_MODEL);
  return (
    <div className="run-view">
      {feedback}
      <div className="run-top">
        <StatusBadge status={run.status} />
        <span className="num" role="status">
          {done} of {run.agents.length} agents finished
        </span>
        <span className="muted">
          {ai
            ? `${model}, checked by code · ${formatUsd(run.costMicros)}`
            : "Rules only, no AI model"}
        </span>
        {run.status === "running" ? (
          <button
            type="button"
            className="btn btn-sm push"
            disabled={busy !== null}
            onClick={() =>
              task("cancel", () => cancel({ workspaceId, runId: run._id }), "Run cancelled")
            }
          >
            <Square size={13} aria-hidden /> Cancel run
          </button>
        ) : run.status === "failed" || run.status === "cancelled" ? (
          <button
            type="button"
            className="btn btn-sm push"
            disabled={busy !== null}
            onClick={() =>
              task("retry", () => retry({ workspaceId, runId: run._id }), "Run restarted")
            }
          >
            <RotateCcw size={13} aria-hidden /> Retry unfinished agents
          </button>
        ) : null}
      </div>
      <div
        className="flow"
        aria-hidden="true"
        style={{ "--done": run.agents.length > 1 ? done / run.agents.length : 0 } as CSSProperties}
      >
        {run.agents.map((a) => {
          const Icon = ICONS[a.agent] ?? Building2;
          return (
            <span key={a._id} data-hue={a.agent} data-state={a.status}>
              <i>
                <Icon size={18} />
              </i>
              {human(a.agent)}
            </span>
          );
        })}
      </div>
      {changes.length ? <p className="run-change num">{changes.join(" · ")}</p> : null}
      {run.error ? (
        <Notice tone="error" title="The run stopped">
          {run.error}
        </Notice>
      ) : null}
      {run.warnings.length ? (
        <Notice tone="warning" title="Some parts were unavailable">
          <ul>
            {run.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      <ol className="agents">
        {run.agents.map((a, i) => {
          const about = AGENTS.find((x) => x.key === a.agent);
          return (
            <li key={a._id} data-status={a.status}>
              <details open={a.status === "running" || a.status === "failed"}>
                <summary>
                  <span className="agent-name" data-hue={a.agent}>
                    {i + 1}. {human(a.agent)}
                  </span>
                  <StatusBadge status={a.status} />
                  <span className="agent-result">
                    <strong>
                      {about?.job}
                      {a.model ? <span className="agent-model">{modelName(a.model)}</span> : null}
                    </strong>
                    {a.error || a.result ? (
                      <span className="sub">{a.error ?? a.result}</span>
                    ) : null}
                  </span>
                </summary>
                <div className="agent-body">
                  {a.model && about ? <p className="agent-ai">With AI: {about.ai}.</p> : null}
                  {a.steps.length ? (
                    <ol className="steps">
                      {a.steps.map((s) => (
                        <li key={`${s.at}-${s.text}`}>
                          <time className="num" dateTime={new Date(s.at).toISOString()}>
                            {new Date(s.at).toLocaleTimeString()}
                          </time>
                          <span>{s.text}</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="muted">No steps recorded yet.</p>
                  )}
                  <dl className="counts inline">
                    <div>
                      <dt>Tool calls</dt>
                      <dd className="num">{a.toolCalls}</dd>
                    </div>
                    <div>
                      <dt>Sources</dt>
                      <dd className="num">{a.sources}</dd>
                    </div>
                    <div>
                      <dt>Claims kept</dt>
                      <dd className="num">{a.claimsExtracted}</dd>
                    </div>
                    <div>
                      <dt>Claims rejected</dt>
                      <dd className="num">{a.claimsRejected}</dd>
                    </div>
                    {ai ? (
                      <div>
                        <dt>AI cost</dt>
                        <dd className="num">{formatUsd(a.costMicros)}</dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
      <p className="muted small">Started {formatTimestamp(run.startedAt)}</p>
    </div>
  );
}
