"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { modelName } from "../../domain/budget";
import { CAPABILITIES } from "../../domain/capabilities";
import type { DemoMatch } from "../../domain/examples";
import { estimateValue, exampleInputs, hoursText } from "../../domain/value";
import { DemoLink } from "./Demos";
import { MatchNumbers, type MatchParts } from "./MatchNumbers";
import { External, StatusBadge, useTask } from "./studio";
import { Badge } from "./ui";
import { useWorkspace } from "./Workspace";

type Opp = FunctionReturnType<typeof api.organizations.get>["opportunities"][number];
export const DOC_LABEL: Record<string, string> = {
  documented: "Documented by Mirror Physics",
  inferred: "Inferred, not documented",
  not_documented: "Not documented",
};

export function Opportunity({
  o,
  first,
  parts,
  demos,
  sourceUrl,
}: {
  o: Opp;
  first: boolean;
  parts: MatchParts | null;
  demos: DemoMatch[] | undefined;
  sourceUrl: (key: string) => { url: string; title: string } | null;
}) {
  const { workspaceId } = useWorkspace();
  const review = useMutation(api.outreach.reviewOpportunity);
  const { busy, run, feedback } = useTask();
  const cap = CAPABILITIES.find((c) => c.key === o.capabilityKey);
  const set = (value: "hypothesis" | "accepted" | "dismissed") =>
    run(value, () => review({ workspaceId, opportunityId: o._id, review: value }));
  const quote = (x: Opp["observed"][number]) => {
    const s = sourceUrl(x.sourceKey);
    return (
      <li key={x.ref}>
        <blockquote>{x.excerpt}</blockquote>
        {s ? <External href={s.url}>{s.title}</External> : x.statement}
      </li>
    );
  };
  return (
    <article className="panel opp">
      <details open={first}>
        <summary>
          <h3>{o.title}</h3>
          <StatusBadge status={o.review} />
          <span className="opp-score num" data-hue="match">
            {Math.round(o.score)}
            <span className="sub"> match</span>
          </span>
          <span className="opp-value num" data-hue="value">
            {hoursText(estimateValue(o.value ?? exampleInputs(o.capabilityKey)))}
            <span className="sub"> hours a month, {o.value ? "estimate" : "example"}</span>
          </span>
        </summary>
        {feedback}
        <MatchNumbers
          id={o._id}
          capabilityKey={o.capabilityKey}
          score={o.score}
          parts={parts}
          saved={o.value}
        />
        <div className="opp-map">
          <section>
            <h4>Observed in public sources</h4>
            <ul className="evidence">{o.observed.slice(0, 2).map(quote)}</ul>
            {o.observed.length > 2 ? (
              <details className="more">
                <summary>{o.observed.length - 2} more from public sources</summary>
                <ul className="evidence">{o.observed.slice(2).map(quote)}</ul>
              </details>
            ) : null}
          </section>
          <section>
            <h4>Hypothesis</h4>
            <p>{o.problem}</p>
            <h4>Proposed Axon integration</h4>
            <p>{o.integration}</p>
            <p className="row">
              <Badge tone={o.documentation === "documented" ? "success" : "warning"}>
                {DOC_LABEL[o.documentation] ?? o.documentation}
              </Badge>
              {cap ? <External href={cap.documentationUrl}>Capability source</External> : null}
              <DemoLink capabilityKey={o.capabilityKey} matches={demos} />
            </p>
            <p className="muted small">{o.plausibility}</p>
          </section>
          <section>
            <h4>Not known</h4>
            <ul>
              {o.unknowns.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <h4>Ask in discovery</h4>
            <ul>
              {o.validate.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            {o.written ? (
              <p className="muted small">
                {modelName(o.written.model)} wrote the first{" "}
                {o.written.questions.length === 1 ? "one" : o.written.questions.length} from their
                own work.
              </p>
            ) : null}
          </section>
        </div>
        <div className="row">
          {o.review !== "accepted" ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy !== null}
              onClick={() => set("accepted")}
            >
              Worth pursuing
            </button>
          ) : null}
          {o.review !== "dismissed" ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy !== null}
              onClick={() => set("dismissed")}
            >
              Dismiss
            </button>
          ) : null}
          {o.review !== "hypothesis" ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={busy !== null}
              onClick={() => set("hypothesis")}
            >
              Reset
            </button>
          ) : null}
        </div>
      </details>
    </article>
  );
}
