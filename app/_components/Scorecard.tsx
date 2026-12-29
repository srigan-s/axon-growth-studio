"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Minus, Plus } from "lucide-react";
import { type CSSProperties, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { Verdict } from "../../domain/feedback";
import {
  howItWent,
  lowestTarget,
  MAX_QUESTIONS,
  MIN_QUESTIONS,
  type Question,
  questionsProblem,
  READY,
  type Result,
  readScorecard,
  toFix,
  tryName,
  usualTarget,
  verdict,
} from "../../domain/pilot";
import { inSentence } from "../../domain/taxonomy";
import { listed } from "../../domain/text";
import { formatDay } from "../_lib/format";
import { hexagon } from "../_lib/hex";
import { Section } from "./kit";
import { Ask, Cells, TICK, useMarking } from "./Marking";
import { ResultPage } from "./ResultPage";
import { useTask } from "./studio";
import { Notice } from "./ui";
import { useWorkspace } from "./Workspace";

type Pilot = FunctionReturnType<typeof api.pilots.get>;
type Card = Pilot["cards"][number];

const STEPS = [
  ["agree", "Agree on the questions", "Before Axon sees them"],
  ["first", "First try", "Their scientist marks each answer"],
  ["fix", "Fix and try again", "Only the ones it missed"],
  ["show", "Ask what they thought", "Once it reaches the target"],
] as const;
const SLOTS = Array.from({ length: MAX_QUESTIONS }, (_, i) => i);

function Steps({
  step,
  skipped,
  heard,
}: {
  step: Result["step"];
  skipped: boolean;
  /** They already said what they thought about this try. */
  heard: boolean;
}) {
  const now = step === "show" && heard ? STEPS.length : STEPS.findIndex(([key]) => key === step);
  return (
    <ol className="score-steps" aria-label="Steps of the pilot">
      {STEPS.map(([key, title, sub], i) => {
        const missed = skipped && key === "fix";
        const state = i > now ? "next" : i === now ? "now" : missed ? "skipped" : "done";
        return (
          <li key={key} data-state={state} aria-current={state === "now" ? "step" : undefined}>
            <svg viewBox="0 0 40 44" aria-hidden="true">
              <polygon points={hexagon(20, 22, 20)} />
              {state === "done" ? (
                <path d={TICK} />
              ) : (
                <text x="20" y="28" textAnchor="middle">
                  {missed ? "–" : i + 1}
                </text>
              )}
            </svg>
            <span>
              <strong>{title}</strong>
              <span className="sub">
                {state === "done"
                  ? "Done"
                  : missed
                    ? "Not needed"
                    : state === "now" && key === "show"
                      ? "It reached the target"
                      : sub}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Blue cells show how many have to be right. */
function TargetCells({ target, of }: { target: number; of: number }) {
  return (
    <svg className="score-goal" viewBox={`0 0 ${of * 26 + 2} 32`} aria-hidden="true">
      {SLOTS.slice(0, of).map((i) => (
        <polygon
          key={i}
          data-on={i < target ? "" : undefined}
          points={hexagon(14 + i * 26, 16, 14)}
        />
      ))}
    </svg>
  );
}

function Agree({
  from,
  saved,
  missing,
  busy,
  onSave,
  onCancel,
}: {
  from: readonly Question[];
  saved: number | null;
  missing: string[];
  busy: boolean;
  onSave: (questions: string[], target: number | null, start: boolean) => void;
  onCancel: (() => void) | null;
}) {
  const [asks, setAsks] = useState(() => SLOTS.map((i) => from[i]?.ask ?? ""));
  const [rows, setRows] = useState(Math.max(MIN_QUESTIONS, from.length));
  const [picked, setPicked] = useState(saved);
  const [extra, setExtra] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const written = asks.map((a) => a.trim()).filter(Boolean);
  const of = Math.max(written.length, MIN_QUESTIONS);
  const lowest = lowestTarget(of);
  const target = Math.min(of, Math.max(lowest, picked ?? usualTarget(of)));
  const problem = questionsProblem(written, target);

  function put(slot: number, lines: readonly string[]) {
    setAsks(asks.map((a, i) => lines[i - slot] ?? a));
    setRows(Math.max(rows, Math.min(MAX_QUESTIONS, slot + lines.length)));
    setExtra(Math.max(0, slot + lines.length - MAX_QUESTIONS));
  }
  function focus(slot: number) {
    if (slot >= MAX_QUESTIONS) return;
    if (slot >= rows) flushSync(() => setRows(slot + 1));
    list.current?.querySelectorAll("input")[slot]?.focus();
  }
  return (
    <div className="score-agree">
      <div>
        <h3>Questions they already know the answer to</h3>
        <p className="muted">
          Their scientists write them and keep the answers to themselves. Include one that is known
          to be hard.
        </p>
        <ol className="score-write" ref={list}>
          {SLOTS.slice(0, rows).map((slot) => (
            <li key={slot} data-on={asks[slot]?.trim() ? "" : undefined}>
              <span className="num" aria-hidden="true">
                {slot + 1}
              </span>
              <input
                aria-label={`Question ${slot + 1}`}
                autoComplete="off"
                maxLength={200}
                value={asks[slot]}
                onChange={(e) => put(slot, [e.target.value])}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  focus(slot + 1);
                }}
                onPaste={(e) => {
                  const lines = e.clipboardData
                    .getData("text")
                    .split(/\r?\n/)
                    .map((l) => l.replace(/^\s*(?:\d{1,2}[.)]|[-*•])\s+/, "").trim())
                    .filter(Boolean);
                  if (lines.length < 2) return;
                  e.preventDefault();
                  put(slot, lines);
                }}
              />
            </li>
          ))}
        </ol>
        {extra ? (
          <p className="sub" role="status">
            {MAX_QUESTIONS} is the most, so {extra} more didn't fit.
          </p>
        ) : null}
        {rows < MAX_QUESTIONS ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => focus(rows)}>
            <Plus size={15} aria-hidden /> Add a question
          </button>
        ) : null}
      </div>
      <div className="score-side">
        <h3 id="score-target">How many have to be right?</h3>
        <fieldset className="score-stepper" aria-labelledby="score-target">
          <button
            type="button"
            className="icon-btn"
            aria-label="One fewer"
            disabled={target <= lowest}
            onClick={() => setPicked(target - 1)}
          >
            <Minus size={18} aria-hidden />
          </button>
          <output className="num">
            <strong>{target}</strong> of {of}
          </output>
          <button
            type="button"
            className="icon-btn"
            aria-label="One more"
            disabled={target >= of}
            onClick={() => setPicked(target + 1)}
          >
            <Plus size={18} aria-hidden />
          </button>
        </fieldset>
        <TargetCells target={target} of={of} />
        <p className="muted">
          Both sides agree on this before anyone sees an answer, so nobody can change it later.
        </p>
        {missing.length ? (
          <Notice tone="warning" title={`Still missing: ${listed(missing)}.`} compact>
            Settle that above first.
          </Notice>
        ) : null}
        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || problem !== null}
            onClick={() => onSave(written, target, true)}
          >
            Agree and start
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !written.length}
            onClick={() => onSave(written, picked, false)}
          >
            Save for later
          </button>
          {onCancel ? (
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
          ) : null}
        </div>
        <p className="sub">{problem ?? "Starting locks the questions and the target."}</p>
      </div>
    </div>
  );
}

function Bar({ result, of }: { result: Result; of: number }) {
  const share = (n: number) => `${(n / of) * 100}%`;
  return (
    <div
      className="score-bar"
      data-passed={result.passed ? "" : undefined}
      style={
        {
          "--right": result.right / of,
          "--first": share(result.firstRight),
          "--target": share(result.target),
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <span className="score-bar-target">Target {result.target}</span>
      <span className="score-bar-track">
        <i />
      </span>
      {result.firstRight < result.right ? (
        <span className="score-bar-first">First try {result.firstRight}</span>
      ) : null}
    </div>
  );
}

const some = (at: readonly number[]) =>
  `Question${at.length === 1 ? "" : "s"} ${listed(at.map((i) => i + 1))}`;

function Missed({
  card,
  result,
  busy,
  onAgain,
}: {
  card: Card;
  result: Result;
  busy: boolean;
  onAgain: () => void;
}) {
  const { misses, canRetry } = result;
  return (
    <>
      <h3>What the engineers need to fix</h3>
      <ul className="score-fix">
        {toFix(card.questions, misses).map(({ name, at }) => (
          <li key={name}>
            <strong>{name}</strong>
            <span>{some(at)}</span>
          </li>
        ))}
      </ul>
      <p>
        Not ready to show another team.{" "}
        {canRetry
          ? "Fix these, then ask them again."
          : `That was the ${tryName(card.tries)}, so agree on a smaller pilot or stop.`}
      </p>
      {canRetry ? (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={onAgain}>
          {misses.length === 1 ? "Ask that one again" : `Ask those ${misses.length} again`}
        </button>
      ) : null}
    </>
  );
}

/** The pilot from the first question to the result. It starts empty: people type every result in. */
export function Scorecard({
  organizationId,
  company,
  pilot,
  heard,
}: {
  organizationId: Id<"organizations">;
  company: string;
  pilot: Pilot;
  heard: Verdict;
}) {
  const { workspaceId } = useWorkspace();
  const save = useMutation(api.pilots.saveQuestions);
  const mark = useMutation(api.pilots.mark);
  const askAgain = useMutation(api.pilots.askAgain);
  const { busy, run, feedback } = useTask();
  const [again, setAgain] = useState<"new" | "same" | null>(null);
  const [card, ...rest] = pilot.cards;
  const result = card ? readScorecard(card) : null;
  const running = card && result && card.tries > 0 && !again;
  const earlier = (again && card?.tries ? pilot.cards : rest).filter((c) => c.tries > 0);
  const { at, setPicked, next, onMark } = useMarking(running ? card : undefined, {
    busy: busy !== null,
    last: "See the result",
    save: async (question, right, why) =>
      Boolean(
        card &&
          (await run("mark", async () => {
            await mark({ workspaceId, id: card._id, question, right, why });
            return true;
          })),
      ),
  });
  const judge = pilot.ready.find((r) => r.item === "scientist")?.detail;
  const of = card?.questions.length ?? 0;
  const ready = new Set(pilot.ready.map((r) => r.item));

  const saveCard = (questions: string[], target: number | null, start: boolean) =>
    run(
      "save",
      async () => {
        const after = again && card ? card._id : null;
        await save({ workspaceId, organizationId, questions, target, start, after });
        setAgain(null);
        setPicked(null);
      },
      start ? "Questions and target locked" : "Saved for later",
    );
  const more = result ? (
    <div className="score-again">
      {result.passed ? (
        <p>
          <strong>Then do it again.</strong> The next team writes new questions, because the
          engineers have seen these. Ask these again after every update, so nothing that works stops
          working.
        </p>
      ) : null}
      <button type="button" className="btn btn-sm" onClick={() => setAgain("new")}>
        Start again with new questions
      </button>
      {result.done && !result.canRetry ? (
        <button type="button" className="btn btn-sm" onClick={() => setAgain("same")}>
          Ask these {of} again
        </button>
      ) : null}
    </div>
  ) : null;
  return (
    <Section id="scorecard" title="Pilot scorecard">
      <p className="muted">
        Did the pilot work? Their scientists ask Axon questions they already know the answers to.
      </p>
      {feedback}
      <Steps
        step={running ? result.step : "agree"}
        skipped={card?.tries === 1 && result?.passed === true}
        heard={heard.total > 0}
      />
      {!running || !card ? (
        <Agree
          from={again === "new" ? [] : (card?.questions ?? [])}
          saved={again === "new" ? null : (card?.target ?? null)}
          missing={READY.filter((r) => !ready.has(r.key)).map((r) => inSentence(r.title))}
          busy={busy !== null}
          onSave={saveCard}
          onCancel={again ? () => setAgain(null) : null}
        />
      ) : at !== null ? (
        <div className="score-run">
          <Ask
            card={card}
            at={at}
            note={
              judge ? `Judge: ${judge}` : "Their scientist decides, not the team running the pilot."
            }
            busy={busy !== null}
            next={next}
            onMark={onMark}
          />
          <div className="score-side">
            <Cells card={card} at={at} onPick={setPicked} />
            <p>
              <strong className="num">{result.right}</strong> right so far.{" "}
              {result.open.length ? `${result.open.length} still to ask.` : ""}
            </p>
            <p className="sub">
              The target is {result.target} of {of}, agreed {formatDay(card.agreedAt ?? 0)}.
            </p>
          </div>
          {more}
        </div>
      ) : (
        <div className="score-done">
          <div className="score-side">
            <p className="score-big num" data-passed={result.passed ? "" : undefined}>
              <strong>{result.right}</strong> of {of} right
            </p>
            <p>{verdict(result.right, result.target)}</p>
            <Bar result={result} of={of} />
            <p className="sub">{howItWent(result, of).join(" ")}</p>
            <Cells card={card} at={null} onPick={setPicked} />
          </div>
          <div>
            {result.passed ? (
              <>
                <h3>
                  {!heard.total
                    ? "It worked. Now ask what they thought"
                    : heard.liked
                      ? "It worked, and they want to keep it"
                      : "It worked, but they aren't sure yet"}
                </h3>
                <p>
                  {heard.total
                    ? `${heard.yes} of ${heard.total} would keep using it. `
                    : "A good score isn't a yes from the people who used it. "}
                  <a className="link" href={heard.liked ? "#teams" : "#feedback"}>
                    {!heard.total
                      ? "Ask them"
                      : heard.liked
                        ? "See their other teams"
                        : "Read what they said"}
                  </a>
                </p>
                <ResultPage
                  company={company}
                  day={formatDay(card.changedAt)}
                  questions={card.questions}
                  result={result}
                />
              </>
            ) : (
              <Missed
                card={card}
                result={result}
                busy={busy !== null}
                onAgain={() =>
                  run("again", () => askAgain({ workspaceId, id: card._id }), "Asking them again")
                }
              />
            )}
          </div>
          {more}
        </div>
      )}
      {earlier.length ? (
        <>
          <h3>Earlier results</h3>
          <ul className="plain-list">
            {earlier.map((c) => {
              const r = readScorecard(c);
              return (
                <li key={c._id}>
                  <span>
                    {r.done
                      ? `${r.right} of ${c.questions.length} right. ${verdict(r.right, r.target)}`
                      : `Stopped with ${r.open.length} of ${c.questions.length} still to ask.`}
                  </span>
                  <span className="sub">
                    Target {r.target}, {tryName(c.tries)}, {formatDay(c.changedAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      <p className="muted small">
        Marks are typed in by hand, here or on the customer's own page, because this app isn't
        connected to Axon. They never change a fit score.
      </p>
    </Section>
  );
}
