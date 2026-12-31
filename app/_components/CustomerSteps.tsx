"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import type { ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import { theirAnswer } from "../../domain/customerPage";
import { aboutThisTry, readFeedback } from "../../domain/feedback";
import { filmMatches } from "../../domain/film";
import { JOURNEY, nothingToSend, readJourney, type StepState } from "../../domain/journey";
import { readScorecard } from "../../domain/pilot";
import { isReady, nextStep } from "../../domain/plans";
import type { Stage } from "../../domain/stages";
import { formatDate, formatDay } from "../_lib/format";
import { hexagon, TICK } from "../_lib/hex";
import { orgHref, useTask } from "./studio";
import { useWorkspace } from "./Workspace";

const SAYS: Record<StepState, string> = {
  done: "done",
  skipped: "not recorded",
  now: "now",
  next: "not yet",
  no: "they said no",
};

/** Where this customer is, from finding them to their other teams, and the one thing to do next. */
export function CustomerSteps({
  data: { org, opportunities, proposal },
}: {
  data: FunctionReturnType<typeof api.organizations.get>;
}) {
  const { workspaceId, roles } = useWorkspace();
  const args = { workspaceId, organizationId: org._id };
  const pilot = useQuery(api.pilots.get, args);
  const said = useQuery(api.feedback.forOrg, args);
  const theirs = useQuery(api.pages.forOrg, args);
  const plan = useQuery(api.plans.forOrg, args);
  const setStage = useMutation(api.organizations.setStage);
  const { busy, run, feedback } = useTask();
  const loading = !pilot || !said || !theirs || !plan;
  const card = pilot?.cards[0];
  const answers = aboutThisTry(said?.answers ?? [], card);
  const planned = opportunities.length > 0 || Boolean(proposal);
  const { steps, now } = readJourney({
    stage: org.stage,
    researched: org.researchStatus === "completed" || planned,
    planned,
    begun: Boolean(pilot?.ready.length || card || plan?.step),
    passed: Boolean(card?.tries && readScorecard(card).passed),
    liked: readFeedback(answers).liked,
  });
  const film = filmMatches(org.disposition, opportunities).length > 0;
  const canEdit = roles.includes("admin") || roles.includes("analyst");
  const record = (stage: Stage, text: string, note: string, primary = false) =>
    canEdit ? (
      <button
        type="button"
        className={`btn btn-sm${primary ? " btn-primary" : ""}`}
        disabled={busy !== null}
        onClick={() => run(stage, () => setStage({ ...args, stage, note }), "Written down")}
      >
        {text}
      </button>
    ) : null;
  const go = (text: string, tab: string) => (
    <Link className="btn btn-sm" href={orgHref(org._id, tab)}>
      {text}
    </Link>
  );

  const page = theirs?.page?.open ? theirs.page : null;
  const later =
    theirAnswer(theirs?.answers.map((a) => a.answer) ?? []) === "later" &&
    theirs?.answers.find((a) => a.answer === "later")?.again;
  const heard = !film
    ? "You wrote to them. What did they say?"
    : later
      ? `They said not now. Ask them again on ${formatDate(later)}.`
      : !page
        ? "They have the video. What did they say?"
        : page.firstAt
          ? `They opened their page on ${formatDay(page.firstAt)}. Their answer shows up here, or write it down yourself.`
          : "They haven't opened their page yet. Their answer shows up here, or write it down yourself.";
  const next: Partial<Record<NonNullable<typeof now>, [string, ReactNode?]>> = {
    research:
      org.researchStatus === "running"
        ? ["Reading their public pages now.", go("Watch it", "history")]
        : ["Run research to read their public pages and check every claim against its source."],
    plan: [nothingToSend(org)],
    video: film
      ? [
          page
            ? "Send them the link to their page with a short message."
            : "Make a page with their video and send them the link.",
          <>
            {go(page ? "Copy their link" : "Make their page", "outreach#page")}
            {go("See the demo that fits", "match#demo")}
            {record("contacted", "I sent it", "Sent the video")}
          </>,
        ]
      : [
          org.disposition === "potential_competitor"
            ? "They may compete with Axon, so there is no video for them."
            : "There is no video, because no match is left to show them.",
          record("contacted", "I wrote to them", "Wrote to them"),
        ],
    yes: [
      heard,
      <>
        {record("pilot_discussion", "They said yes", "They said yes to a pilot", true)}
        {record("lost", "They said no", "They said no to a pilot")}
      </>,
    ],
    pilot: plan?.step
      ? [
          "They said yes, so run the pilot with them.",
          go("Open the pilot", card ? "pilot#scorecard" : "pilot#ready"),
        ]
      : ["They said yes. Start their free weeks.", go("Start them", "pilot#plan")],
    feedback: answers.length
      ? [
          "It worked, but they aren't sure yet. Fix what they asked for, then ask again.",
          go("Read what they said", "pilot#feedback"),
        ]
      : ["It worked. Ask the people who used it.", go("Ask them", "pilot#feedback")],
    teams: [
      "They want to keep using it. Show how it fits their other teams.",
      <>
        {go("See the teams", "pilot#teams")}
        {go(
          plan && isReady(plan.needs)
            ? `Move them to ${nextStep(plan.step)?.name}`
            : "See their plan",
          "pilot#plan",
        )}
      </>,
    ],
  };
  const [text, action] = now
    ? (next[now] ?? [""])
    : org.stage === "lost"
      ? [
          "They said no.",
          record("pilot_discussion", "They changed their mind", "They said yes to a pilot"),
        ]
      : ["This one is archived."];
  return (
    <div className="customer no-print">
      <ol className="customer-steps" aria-label="Where this customer is" aria-busy={loading}>
        {steps.map(({ key, name, tab, state: known }, i) => {
          const state = loading ? "next" : known;
          return (
            <li key={key} data-state={state} aria-current={state === "now" ? "step" : undefined}>
              <Link href={orgHref(org._id, tab)}>
                <svg viewBox="0 0 40 44" aria-hidden="true">
                  <polygon points={hexagon(20, 22, 20)} />
                  {state === "done" ? (
                    <path d={TICK} />
                  ) : state === "no" ? (
                    <path d="M14 16 26 28 M26 16 14 28" />
                  ) : (
                    <text x="20" y="28" textAnchor="middle">
                      {state === "skipped" ? "–" : i + 1}
                    </text>
                  )}
                </svg>
                <span>
                  {name} <span className="sr-only">({SAYS[state]})</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      <div className="customer-next">
        {loading ? null : (
          <>
            <p>
              {now ? <strong>{JOURNEY.find((s) => s.key === now)?.name}: </strong> : null}
              {text}
            </p>
            {action}
          </>
        )}
      </div>
      {feedback}
    </div>
  );
}
