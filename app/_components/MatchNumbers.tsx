"use client";

import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { MATCH_PARTS, METRICS } from "../../domain/explain";
import { MATCH_WEIGHTS } from "../../domain/matching";
import {
  dollarsText,
  estimateValue,
  exampleInputs,
  hoursText,
  runMeaning,
  type ValueInputs,
  valueProblem,
} from "../../domain/value";
import { useTask } from "./studio";
import { Badge } from "./ui";
import { useWorkspace } from "./Workspace";

export type MatchParts = Record<(typeof MATCH_PARTS)[number][0], number>;
const FIELDS: [keyof ValueInputs, string][] = [
  ["runsPerMonth", "Runs a month"],
  ["hoursPerRun", "Hands-on hours a run"],
  ["shareLow", "Time removed, low %"],
  ["shareHigh", "Time removed, high %"],
  ["hourlyRate", "Cost of an hour, $"],
];
const asText = (v: ValueInputs) =>
  Object.fromEntries(FIELDS.map(([k]) => [k, String(v[k])])) as Record<keyof ValueInputs, string>;

/** The two numbers on a match, each with its definition and its working. They never affect each other. */
export function MatchNumbers({
  id,
  capabilityKey,
  score,
  parts,
  saved,
}: {
  id: Id<"opportunities">;
  capabilityKey: string;
  score: number;
  parts: MatchParts | null;
  saved: ValueInputs | undefined;
}) {
  const { workspaceId } = useWorkspace();
  const save = useMutation(api.outreach.setValue);
  const { busy, run, feedback } = useTask();
  const example = exampleInputs(capabilityKey);
  const [form, setForm] = useState(() => asText(saved ?? example));
  const typed = Object.fromEntries(
    FIELDS.map(([k]) => [k, form[k].trim() === "" ? Number.NaN : Number(form[k])]),
  ) as unknown as ValueInputs;
  const problem = valueProblem(typed);
  const shown = saved ?? example;
  const e = estimateValue(shown);
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!problem)
      void run(
        "value",
        () => save({ workspaceId, opportunityId: id, value: typed }),
        "Estimate updated",
      );
  };
  const share =
    shown.shareLow === shown.shareHigh ? shown.shareLow : `${shown.shareLow} to ${shown.shareHigh}`;
  return (
    <div className="opp-numbers">
      <section data-hue="match">
        <h4>
          Match: <span className="num">{Math.round(score)} of 100</span>
        </h4>
        <p className="muted">
          This shows {METRICS.match.short}. {METRICS.match.not}
        </p>
        {parts ? (
          <dl className="counts">
            {MATCH_PARTS.map(([k, name, how]) => (
              <div key={k}>
                <dt>
                  {name}
                  <span className="sub">{how}</span>
                </dt>
                <dd className="num">
                  {Math.round(MATCH_WEIGHTS[k] * parts[k] * 10) / 10} of {MATCH_WEIGHTS[k]}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </section>
      <section data-hue="value">
        <h4>
          Estimated value: <span className="num">{hoursText(e)} hours a month</span>
        </h4>
        <p className="row">
          <strong className="num">{dollarsText(e)} a month</strong>
          <Badge tone={saved ? "success" : "warning"}>
            {saved ? "Numbers entered by your team" : "Example numbers, not evidence"}
          </Badge>
        </p>
        <p className="num">
          {shown.runsPerMonth} runs × {shown.hoursPerRun} hours = {e.hoursToday} hours of hands-on
          work a month. Removing {share}% frees {hoursText(e)} hours, at ${shown.hourlyRate} an
          hour.
        </p>
        <p className="muted">
          One run means {runMeaning(capabilityKey)}.{" "}
          {saved
            ? "Test the share removed in a pilot."
            : "Public sources don't say how often this team does it or how long it takes, so ask them."}{" "}
          Don't add up estimates from different matches, because they can cover the same hours.
        </p>
        {feedback}
        <details className="more">
          <summary>{saved ? "Change the numbers" : "Enter this team's numbers"}</summary>
          <form className="value-form" onSubmit={submit}>
            {FIELDS.map(([k, name]) => (
              <label className="field" key={k}>
                <span>{name}</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={form[k]}
                  onChange={(ev) => setForm({ ...form, [k]: ev.target.value })}
                />
              </label>
            ))}
            <p className="value-preview num" role="status">
              {problem ??
                `${hoursText(estimateValue(typed))} hours, ${dollarsText(estimateValue(typed))} a month`}
            </p>
            <div className="row">
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={busy !== null || problem !== null}
              >
                Save numbers
              </button>
              {saved ? (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={busy !== null}
                  onClick={() =>
                    run(
                      "reset",
                      async () => {
                        await save({ workspaceId, opportunityId: id, value: null });
                        setForm(asText(example));
                      },
                      "Back to example numbers",
                    )
                  }
                >
                  Use example numbers
                </button>
              ) : null}
            </div>
          </form>
        </details>
      </section>
    </div>
  );
}
