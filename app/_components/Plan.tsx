"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  isReady,
  type Need,
  nextStep,
  PLAN_STEPS,
  type PlanStep,
  PRICE_LENGTH,
  progress,
} from "../../domain/plans";
import { PRICING } from "../../domain/published";
import { formatDate } from "../_lib/format";
import { hexagon, TICK } from "../_lib/hex";
import { Section } from "./kit";
import { Days, PlanSteps, when } from "./PlanSteps";
import { OrgLink, orgHref, useTask } from "./studio";
import { Badge, External } from "./ui";
import { useWorkspace } from "./Workspace";

/** The day on this computer's calendar, which can differ from the day in London. */
const localDay = (ms: number) => new Date(ms).toLocaleDateString("en-CA");

const MET = { true: "Yes", false: "Not yet", null: "Not known yet" } as const;
const MARK = { true: TICK, false: "M14 16 26 28 M26 16 14 28" } as const;
const WHERE: Partial<Record<Need["key"], [string, string]>> = {
  passed: ["Open the scorecard", "pilot#scorecard"],
  keep: ["Ask them", "pilot#feedback"],
  security: ["Tick it off", "pilot#ready"],
};

function Needed({ met }: { met: boolean | null }) {
  return (
    <svg viewBox="0 0 40 44" aria-hidden="true">
      <polygon points={hexagon(20, 22, 19)} />
      {met === null ? (
        <text x="20" y="28.5">
          ?
        </text>
      ) : (
        <path d={MARK[`${met}`]} />
      )}
    </svg>
  );
}

/** Where this customer is on Mirror Physics' own plan, and what to have before the next step. */
export function Plan({
  organizationId,
  plan,
}: {
  organizationId: Id<"organizations">;
  plan: FunctionReturnType<typeof api.plans.forOrg>;
}) {
  const { workspaceId, roles } = useWorkspace();
  const args = { workspaceId, organizationId };
  const start = useMutation(api.plans.start);
  const undo = useMutation(api.plans.undo);
  const setPrice = useMutation(api.plans.setPrice);
  const { busy, run, feedback } = useTask();
  const [openedAt] = useState(() => Date.now());
  const canEdit = roles.includes("admin") || roles.includes("analyst");
  const { dates, step, needs } = plan;
  const next = nextStep(step);
  const began = step && dates[step];
  const priced = step === "explore" ? "evaluate" : "enterprise";
  const today = localDay(openedAt);
  return (
    <Section id="plan" title="Their plan">
      {feedback}
      <div className="plan-both">
        <div>
          <PlanSteps theirs now={progress(dates, openedAt)} />
          <p className="sub">
            The steps are the ones on <External href={PRICING.url}>Mirror's pricing page</External>,
            which names no prices.
          </p>
        </div>
        <div className="plan-next">
          <h3>
            {!next
              ? "They're on the last step"
              : needs.length
                ? `What they need for ${next.name}`
                : "Start with the free weeks"}
          </h3>
          {needs.length ? (
            <>
              <p className="sub">
                {needs.filter((n) => n.met).length} of {needs.length}. This list is ours, not
                Mirror's.
              </p>
              <ul>
                {needs.map(({ key, text, met }) => {
                  const go = met ? undefined : WHERE[key];
                  return (
                    <li key={key} data-met={`${met}`}>
                      <Needed met={met} />
                      <div>
                        <p>{text}</p>
                        <p className="sub">
                          {MET[`${met}`]}
                          {go ? (
                            <>
                              .{" "}
                              <Link className="link" href={orgHref(organizationId, go[1])}>
                                {go[0]}
                              </Link>
                            </>
                          ) : null}
                        </p>
                        {key === "price" && canEdit ? (
                          <form
                            className="row"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const price = String(new FormData(e.currentTarget).get("price"));
                              void run(
                                "price",
                                () => setPrice({ ...args, step: priced, price }),
                                price.trim() ? "Price saved" : "Price removed",
                              );
                            }}
                          >
                            <label className="field">
                              <span className="sr-only">Price for {next?.name}</span>
                              <input
                                key={priced}
                                name="price"
                                placeholder="The price you gave them"
                                defaultValue={plan.prices[priced] ?? ""}
                                maxLength={PRICE_LENGTH}
                              />
                            </label>
                            <button type="submit" className="btn btn-sm" disabled={busy !== null}>
                              Save
                            </button>
                          </form>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : next ? (
            <p>They get all of Axon for up to two weeks and pay nothing.</p>
          ) : null}
          {next && canEdit ? (
            <form
              className="row plan-start"
              onSubmit={(e) => {
                e.preventDefault();
                const day = String(new FormData(e.currentTarget).get("day"));
                void run(
                  "start",
                  () =>
                    start({
                      ...args,
                      step: next.key,
                      startedAt: new Date(`${day}T00:00`).getTime(),
                    }),
                  `${next.name} started`,
                );
              }}
            >
              <label className="field">
                <span>First day</span>
                <input
                  key={next.key}
                  type="date"
                  name="day"
                  required
                  defaultValue={today}
                  max={today}
                />
              </label>
              <button
                type="submit"
                className={`btn${!step || isReady(needs) ? " btn-primary" : ""}`}
                disabled={busy !== null}
              >
                Start {next.name}
              </button>
            </form>
          ) : null}
          {began ? (
            <p className="sub">
              {PLAN_STEPS.find((s) => s.key === step)?.name} started {formatDate(localDay(began))}.{" "}
              {canEdit ? (
                <button
                  type="button"
                  className="link"
                  disabled={busy !== null}
                  onClick={() => run("undo", () => undo(args), "Taken back")}
                >
                  Take it back
                </button>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>
    </Section>
  );
}

type Customers = FunctionReturnType<typeof api.plans.list>;

/** What the plan asks of us today, for the list of decisions. */
export function planDecisions(customers: Customers, now: number) {
  return customers.flatMap((c) => {
    const say = !c.step
      ? `${c.name} said yes. Start their free weeks`
      : c.ready
        ? `${c.name} is ready for ${nextStep(c.step)?.name}`
        : progress(c.dates, now)?.daysLeft === 0
          ? `${c.name}: ${c.step === "explore" ? "the free weeks" : "the test months"} are over`
          : null;
    return say ? [{ key: `plan-${c.id}`, text: say, href: orgHref(c.id, "pilot#plan") }] : [];
  });
}

/** Everyone who said yes, under the step they are on. */
export function WhereTheyAre({ customers, now }: { customers: Customers; now: number }) {
  const columns: [PlanStep | null, string][] = [
    [null, "Said yes"],
    ...PLAN_STEPS.map((s): [PlanStep, string] => [s.key, s.name]),
  ];
  return (
    <Section title="Where each customer is" id="customers">
      <ul className="board">
        {columns.map(([key, name]) => {
          const here = customers.filter((c) => c.step === key);
          return (
            <li key={name} data-empty={here.length ? undefined : ""}>
              <h3>
                {name} <span className="num">{here.length}</span>
              </h3>
              <ul>
                {here.map((c) => {
                  const at = progress(c.dates, now);
                  const day = at && when(at);
                  return (
                    <li key={c.id}>
                      <OrgLink id={c.id} name={c.name} tab="pilot#plan" />
                      {day ? <p className="sub">{day}</p> : null}
                      {at?.of ? <Days now={{ ...at, of: at.of }} /> : null}
                      {c.ready ? (
                        <Badge tone="success">Ready for {nextStep(c.step)?.name}</Badge>
                      ) : c.missing.length ? (
                        <>
                          <p className="sub">Still to get for {nextStep(c.step)?.name}:</p>
                          <ul className="sub">
                            {c.missing.map((text) => (
                              <li key={text}>{text}</li>
                            ))}
                          </ul>
                        </>
                      ) : key === null ? (
                        <p className="sub">Hasn't started yet.</p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
