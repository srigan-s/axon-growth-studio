"use client";

import { useMutation, useQuery } from "convex/react";
import { Flame } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { type SignalStatus, WARMTH_SIGNALS, warmthLabel } from "../../domain/warmth";
import { formatTimestamp } from "../_lib/format";
import { MetricNote } from "./explain";
import { Section } from "./kit";
import { External, Fit, Loading, OrgLink, useTask } from "./studio";
import { Notice } from "./ui";
import { useWorkspace } from "./Workspace";

const SampleNotice = () => (
  <Notice tone="warning" title="Sample data">
    These signals, scores and contacts are made up to show how this works. They say nothing about
    the real organizations. Set a Sixtyfour API key to run real checks.
  </Notice>
);

function Score({ score, sample }: { score: number | null; sample: boolean }) {
  return (
    <span className="warm-score num" data-hue="warmth">
      {score === null ? "Unknown" : `${score} · ${warmthLabel(score)}`}
      {sample ? " (sample)" : ""}
    </span>
  );
}

const credits = (n: number) => `${n} ${n === 1 ? "credit" : "credits"}`;

export function WarmLeads() {
  const { workspaceId } = useWorkspace();
  const d = useQuery(api.leads.list, { workspaceId });
  const check = useMutation(api.leads.check);
  const { busy, run, feedback } = useTask();
  if (!d) return <Loading what="warm leads" />;
  return (
    <Section
      title="Warm leads"
      id="warm"
      icon={<Flame size={18} aria-hidden />}
      action={
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={busy !== null || d.running > 0 || d.next === 0}
          onClick={() => run("check", () => check({ workspaceId }))}
        >
          {d.running ? `Checking ${d.running}…` : "Find warmer leads"}
        </button>
      }
    >
      <MetricNote of={["warmth"]} />
      {feedback}
      {d.live ? null : <SampleNotice />}
      {d.failed ? (
        <Notice tone="error" title={`${d.failed} could not be checked`} compact>
          {d.error}
        </Notice>
      ) : null}
      {d.leads.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Organization</th>
                <th>Warmth</th>
                <th>Fit</th>
              </tr>
            </thead>
            <tbody>
              {d.leads.map((l) => (
                <tr key={l.id}>
                  <td>
                    <OrgLink id={l.id} name={l.name} tab="outreach" />
                    <span className="sub">
                      {l.reasons.map((k) => WARMTH_SIGNALS[k].name).join(", ") ||
                        (l.score === null ? "Could not be checked" : "Nothing recent")}
                    </span>
                  </td>
                  <td>
                    <Score score={l.score} sample={l.sample} />
                  </td>
                  <td>
                    <Fit fit={l.observedFit} coverage={l.coverage} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="muted small">
        {d.next
          ? `The next check covers ${d.next} ${d.next === 1 ? "organization" : "organizations"}, shortlisted ones first, and uses ${d.live ? `up to ${credits(d.credits)}` : "no credits"}.`
          : "Every prospect has been checked."}
      </p>
    </Section>
  );
}

const WHY: Record<Exclude<SignalStatus, "found">, string> = {
  not_found: "Looked for, not found.",
  unverified: "Reported, but without enough proof or a recent date, so it earns nothing.",
  unknown: "Could not be checked.",
};

export function Warmth({ organizationId }: { organizationId: Id<"organizations"> }) {
  const { workspaceId } = useWorkspace();
  const d = useQuery(api.leads.get, { workspaceId, organizationId });
  const check = useMutation(api.leads.check);
  const { busy, run, feedback } = useTask();
  if (!d) return <Loading what="warmth" />;
  const { row } = d;
  const running = row?.status === "running";
  const done = row?.status === "done" ? row : null;
  return (
    <Section
      title="Reasons to talk now"
      id="warmth"
      icon={<Flame size={18} aria-hidden />}
      action={
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy !== null || running || Boolean(done && !done.sample && !d.live)}
          onClick={() => run("check", () => check({ workspaceId, organizationId }))}
        >
          {running ? "Checking…" : done ? "Check again" : "Check warmth"} (
          {d.live ? credits(d.credits) : "sample"})
        </button>
      }
    >
      <MetricNote of={["warmth"]} />
      {feedback}
      {row?.status === "failed" ? (
        <Notice tone="error" title="The check failed" compact>
          {row.error}
        </Notice>
      ) : null}
      {done ? (
        <>
          {done.sample ? <SampleNotice /> : null}
          <p>
            <Score score={done.score} sample={done.sample} />
          </p>
          <ul className="plain-list warm-list" data-hue="warmth">
            {done.signals.map((s) => (
              <li key={s.key}>
                <strong>{WARMTH_SIGNALS[s.key].name}</strong>{" "}
                <span className="warm-points num">
                  {s.status === "found" ? WARMTH_SIGNALS[s.key].points : 0} of{" "}
                  {WARMTH_SIGNALS[s.key].points}
                </span>
                <p>
                  {s.detail ? `${s.detail}${s.date ? ` (${s.date})` : ""}. ` : null}
                  {s.status === "found" ? null : WHY[s.status]}
                </p>
                {s.sources.length && s.status !== "not_found" && s.status !== "unknown" ? (
                  <span className="sub">
                    {done.sample
                      ? "A real check links its sources here."
                      : s.sources.map((u) => (
                          <span key={u}>
                            <External href={u}>
                              {new URL(u).hostname.replace(/^www\./, "")}
                            </External>{" "}
                          </span>
                        ))}
                    {s.confidence === null ? null : ` ${Math.round(s.confidence)}% confidence`}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {done.people.length > 1 ? (
            <p>
              Also found:{" "}
              {done.people
                .slice(1)
                .map((p) => `${p.name}, ${p.title}`)
                .join("; ")}
              .
            </p>
          ) : null}
          <p className="muted small">Checked {formatTimestamp(done.finishedAt)}.</p>
        </>
      ) : null}
    </Section>
  );
}
