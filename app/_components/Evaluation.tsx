import attribution from "../../data/evaluation/attribution.json";
import labels from "../../data/evaluation/labels.json";
import live from "../../data/evaluation/live-runs.json";
import results from "../../data/evaluation/results.json";
import { DIMENSION_LABELS, type Dimension } from "../../domain/scoring";
import { formatInt } from "../_lib/format";
import { KpiStrip, Section } from "./kit";
import { label } from "./studio";
import { Notice } from "./ui";

const { citations, workflows, capabilities, entities, consistency, ranking, completeness } =
  results;
const seconds = live.runs.map((r) => r.seconds).sort((a, b) => a - b);
const median = seconds[Math.floor(seconds.length / 2)] ?? 0;
const slowest = seconds.at(-1) ?? 0;
const total = (f: (r: (typeof live.runs)[number]) => number) =>
  live.runs.reduce((n, r) => n + f(r), 0);
const list = (keys: string[]) => (keys.length ? keys.map(label).join(", ") : "None");

const ACTION: Record<string, string> = {
  join: "Join",
  ask: "Ask a person",
  separate: "Keep separate",
};

const MEASURES: [string, string, string][] = [
  [
    "Citation correctness",
    `${formatInt(citations.traced)} of ${formatInt(citations.claims)}`,
    "Claims whose quoted text appears word for word in the stored record they cite. This does not show that the claim is true.",
  ],
  [
    "Source attribution",
    `${attribution.confirmed} of ${attribution.records}`,
    "Labelled records whose printed affiliation names the organization. The rest rely on the registry's own institution match.",
  ],
  [
    "Workflow precision",
    `${workflows.precision}%`,
    `Share of extracted workflows the reviewer agreed the authors performed. ${workflows.extra} were background mentions or lab measurements.`,
  ],
  [
    "Workflow recall",
    `${workflows.recall}%`,
    `Share of workflows the reviewer found that the rules also found. ${workflows.missed} were missed.`,
  ],
  [
    "Capability relevance",
    `${capabilities.precision}% precise, ${capabilities.recall}% found`,
    "Axon capabilities suggested from extracted workflows, compared with those suggested from the reviewer's labels.",
  ],
  [
    "Entity resolution",
    `${entities.correct} of ${entities.pairs}`,
    `Name pairs handled as expected. ${entities.wrongMerges} were joined wrongly. The rest are missed duplicates or pairs sent to a person.`,
  ],
  [
    "Repeatability",
    `${consistency.identical} of ${consistency.checked}`,
    "Organizations with the same score when the same records are read in a different order.",
  ],
  [
    "Ranking stability",
    `At least ${ranking.fewestTop10Kept} of 10`,
    `Top ten organizations that stay in the top ten when any one weight moves by 20%, across ${ranking.scenarios} changes.`,
  ],
];

export function Evaluation() {
  return (
    <>
      <Notice tone="warning" title="A small check by the builder, not a scientific validation">
        <p>
          {labels.labeller} {labels.method}
        </p>
      </Notice>
      <KpiStrip
        label="Evaluation summary"
        items={[
          { value: workflows.perOrg.length, label: "Organizations reviewed" },
          { value: workflows.records, label: "Records labelled" },
          { value: `${workflows.precision}%`, label: "Workflow precision" },
          { value: `${workflows.recall}%`, label: "Workflow recall" },
          { value: entities.wrongMerges, label: "Wrong merges" },
        ]}
      />
      <Section title="Measures">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Measure</th>
                <th>Result</th>
                <th>What it means</th>
              </tr>
            </thead>
            <tbody>
              {MEASURES.map(([name, value, meaning]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td className="nowrap">{value}</td>
                  <td>{meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Where the rules and the reviewer disagreed">
        <details className="more">
          <summary>Show every disagreement</summary>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Record</th>
                  <th>Organization</th>
                  <th>Found by rules only</th>
                  <th>Found by reviewer only</th>
                </tr>
              </thead>
              <tbody>
                {workflows.errors.map((e) => (
                  <tr key={e.source}>
                    <td className="quote">{e.source}</td>
                    <td>{e.organization}</td>
                    <td>{list(e.extra)}</td>
                    <td>{list(e.missed)}</td>
                  </tr>
                ))}
                {entities.disagreements.map((e) => (
                  <tr key={`${e.a}${e.b}`}>
                    <td>
                      {e.a} / {e.b}
                    </td>
                    <td>Name pair: {e.why}</td>
                    <td>{ACTION[e.got]}</td>
                    <td>{ACTION[e.expected]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Section>
      <Section title="How much is known">
        <p>
          On average {completeness.averageCoverage}% of the scoring weight has evidence. The rest is
          shown as unknown and never counted as zero.
        </p>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Dimension</th>
                <th>Organizations with evidence</th>
              </tr>
            </thead>
            <tbody>
              {completeness.known.map((k) => (
                <tr key={k.dimension}>
                  <th scope="row">{DIMENSION_LABELS[k.dimension as Dimension]}</th>
                  <td>
                    {k.organizations} of {results.organizations}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Live research runs">
        <p>
          {live.runs.length} organizations were researched from public sources on {live.ranOn}. A
          run took {median} seconds at the median and {slowest} seconds at most, with{" "}
          {formatInt(total((r) => r.toolCalls))} lookups in total. AI spend was $
          {total((r) => r.aiCostUsd).toFixed(2)} because no model was called.
        </p>
      </Section>
    </>
  );
}
