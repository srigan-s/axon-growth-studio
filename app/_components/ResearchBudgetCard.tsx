import type { ReactNode } from "react";
import type { OverviewData } from "../_lib/view";

const money = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;

export function ResearchBudgetCard({
  budget,
  unavailable = "Budget is tracked per signed-in workspace.",
  title = "Research budget",
  children,
}: {
  title?: string;
  budget: OverviewData["budget"];
  unavailable?: string;
  children?: ReactNode;
}) {
  const remaining = budget
    ? Math.max(0, budget.limitMicros - budget.spentMicros - budget.reservedMicros)
    : null;
  return (
    <section className="card ov-budget" aria-labelledby="budget-h" id="budget">
      <h2 id="budget-h" className="ov-h">
        {title}
      </h2>
      {budget && remaining !== null ? (
        <>
          <div className="ov-budget-summary">
            <p className="ov-budget-main">
              <span className="big-num num">{money(remaining)}</span>{" "}
              <span className="muted">of {money(budget.limitMicros)} remaining</span>
            </p>
            <p className="ov-runs">
              <span className="muted">Research runs </span>
              <strong className="num">
                {budget.realRunsStarted} / {budget.realRunsLimit}
              </strong>
            </p>
          </div>
          <div
            className="budget-bar"
            role="img"
            aria-label={`Spent ${money(budget.spentMicros)}, reserved ${money(budget.reservedMicros)}, remaining ${money(remaining)}`}
          >
            <span
              className="spent"
              style={{ width: `${(budget.spentMicros / budget.limitMicros) * 100}%` }}
            />
            <span
              className="reserved"
              style={{ width: `${(budget.reservedMicros / budget.limitMicros) * 100}%` }}
            />
          </div>
          <div className="legend">
            <span>
              <i className="l-spent" />
              Spent {money(budget.spentMicros)}
            </span>
            <span>
              <i className="l-reserved" />
              Reserved {money(budget.reservedMicros)}
            </span>
          </div>
          {children}
        </>
      ) : (
        <p className="muted">{unavailable}</p>
      )}
    </section>
  );
}
