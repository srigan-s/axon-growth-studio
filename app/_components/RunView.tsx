"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { RotateCcw, Square } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { human } from "../../domain/stages";
import { formatDuration, formatInt, formatTimestamp, formatUsd } from "../_lib/format";
import { StatusBadge, useTask } from "./studio";
import { Notice } from "./ui";
import { useWorkspace } from "./Workspace";

export type RunData = NonNullable<FunctionReturnType<typeof api.research.forOrg>>;

const span = (a: number | null, b: number | null) =>
  a === null ? "Not started" : formatDuration((b ?? Date.now()) - a);

function change(name: string, before: number | null, after: number | null, unit = "") {
  if (after === null) return null;
  const f = (n: number | null) => (n === null ? "unknown" : `${Math.round(n)}${unit}`);
  return `${name} ${f(before)} → ${f(after)}`;
}

/** One research run: what each agent did, step by step, with its real counts and cost. */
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
  return (
    <div className="run-view">
      {feedback}
      <div className="run-top">
        <StatusBadge status={run.status} />
        <span className="num" role="status">
          {done} of {run.agents.length} agents finished
        </span>
        <span className="muted">{span(run.startedAt, run.finishedAt)}</span>
        <span className="muted">{formatUsd(run.costMicros)} AI cost</span>
        <span className="muted">
          {run.mode === "model" ? "Claude with source checks" : "Rules only, no AI model"}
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
      {changes.length ? <p className="run-change num">{changes.join(" · ")}</p> : null}
      {run.error ? (
        <Notice tone="error" title="The run stopped">
          {run.error}
        </Notice>
      ) : null}
      {run.warnings.length ? (
        <Notice tone="warning" title="Some sources were unavailable">
          <ul>
            {run.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      <ol className="agents">
        {run.agents.map((a) => (
          <li key={a._id} data-status={a.status}>
            <details open={a.status === "running" || a.status === "failed"}>
              <summary>
                <span className="agent-name">{human(a.agent)}</span>
                <StatusBadge status={a.status} />
                <span className="agent-result">{a.error ?? a.result ?? ""}</span>
                <span className="muted num">
                  {a.startedAt === null ? "" : span(a.startedAt, a.finishedAt)}
                </span>
              </summary>
              <div className="agent-body">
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
                  <div>
                    <dt>Model</dt>
                    <dd>{a.model ?? "None"}</dd>
                  </div>
                  <div>
                    <dt>Tokens</dt>
                    <dd className="num">{formatInt(a.inputTokens + a.outputTokens)}</dd>
                  </div>
                  <div>
                    <dt>Cost</dt>
                    <dd className="num">{formatUsd(a.costMicros)}</dd>
                  </div>
                  <div>
                    <dt>Attempts</dt>
                    <dd className="num">{a.attempts}</dd>
                  </div>
                </dl>
              </div>
            </details>
          </li>
        ))}
      </ol>
      <p className="muted small">Started {formatTimestamp(run.startedAt)}</p>
    </div>
  );
}
