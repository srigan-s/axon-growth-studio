import type { CSSProperties } from "react";
import { PLAN_STEPS, type Progress } from "../../domain/plans";
import { hexagon, TICK } from "../_lib/hex";

const DAYS_IN_CELL = (of: number) => (of > 14 ? 7 : 1);

/** One cell for each day of the free weeks, or for each week of the paid test. */
export function Days({ now }: { now: Progress & { of: number } }) {
  const size = DAYS_IN_CELL(now.of);
  const cells = Array.from({ length: Math.ceil(now.of / size) }, (_, i) => i * size + 1);
  return (
    <svg
      className="plan-days"
      viewBox={`0 0 ${cells.length * 16 + 2} 20`}
      style={{ maxWidth: cells.length * 20 }}
      aria-hidden="true"
    >
      {cells.map((first, i) => (
        <polygon
          key={first}
          data-on={now.day >= first ? "" : undefined}
          style={{ "--i": i } as CSSProperties}
          points={hexagon(9 + i * 16, 10, 8.4)}
        />
      ))}
    </svg>
  );
}

export const when = ({ day, of, daysLeft }: Progress) =>
  of === null ? null : daysLeft ? `Day ${day} of ${of}` : `The ${of} days are over`;

/** The steps are written to the customer. On our side they are about them. */
const aboutThem = (text: string) =>
  text.replace("Your", "Their").replace("your", "their").replace("you", "they");

/** The three steps on Mirror Physics' pricing page, and where this company is on them. */
export function PlanSteps({
  now,
  theirs = false,
}: {
  now: Progress | null;
  /** True on our side, where it says "they" instead of "you". */
  theirs?: boolean;
}) {
  const say = theirs ? aboutThem : (text: string) => text;
  const at = PLAN_STEPS.findIndex((s) => s.key === now?.step);
  return (
    <ol className="plan">
      {PLAN_STEPS.map((s, i) => {
        const state = i < at ? "done" : i === at ? "now" : "next";
        const day = state === "now" && now ? when(now) : null;
        return (
          <li key={s.key} data-state={state} aria-current={state === "now" ? "step" : undefined}>
            <svg className="plan-mark" viewBox="0 0 40 44" aria-hidden="true">
              <polygon points={hexagon(20, 22, 19)} />
              {state === "done" ? (
                <path d={TICK} />
              ) : (
                <text x="20" y="28.5">
                  {i + 1}
                </text>
              )}
            </svg>
            <div>
              <h3>
                {s.name}
                {state === "done" ? <span className="sr-only"> (done)</span> : null}
              </h3>
              <p>
                <strong>{s.price}</strong>, {say(s.time).toLowerCase()}
              </p>
              {state === "now" ? (
                <div className="plan-here">
                  <p>
                    <strong>{theirs ? "They are here" : "You are here"}</strong>
                    {day ? `, ${day.toLowerCase()}` : ""}
                  </p>
                  {now?.of ? <Days now={{ ...now, of: now.of }} /> : null}
                </div>
              ) : null}
              <ul>
                {s.includes.map((text) => (
                  <li key={text}>{say(text)}</li>
                ))}
              </ul>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
