import Link from "next/link";
import { METRICS, type MetricKey, type Rubric } from "../../domain/explain";

/** The short definition of each number, one click from where it appears. */
export function MetricNote({ of }: { of: MetricKey[] }) {
  return (
    <details className="more metric-note">
      <summary>What do these numbers mean?</summary>
      <p className="muted">
        {of.map((k) => (
          <span key={k}>
            <strong>{METRICS[k].name}</strong> ({METRICS[k].unit}) is {METRICS[k].short}.{" "}
          </span>
        ))}
        <Link href="/guide#numbers">How it works</Link>
      </p>
    </details>
  );
}

export function RubricRules({ r }: { r: Rubric }) {
  return (
    <>
      <ul>
        {r.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <p>
        The most it can score is {r.max}. {r.why} Unknown, not zero, if {r.unknown}.
      </p>
    </>
  );
}
