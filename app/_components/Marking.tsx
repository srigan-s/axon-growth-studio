"use client";

import { Check, X } from "lucide-react";
import { type CSSProperties, useState } from "react";
import {
  isAsked,
  MISSES,
  type Miss,
  outcome,
  type Question,
  readScorecard,
  tryName,
} from "../../domain/pilot";
import { hexagon } from "../_lib/hex";

/** Used by our scorecard and by the page the customer marks themselves, so both show the same thing. */
export interface Marked {
  questions: Question[];
  target: number | null;
  tries: number;
}
export const TICK = "M12 22.5 17.5 28 28 17";

/** Which question is on screen, and when to move to the next one. `save` says whether it worked. */
export function useMarking(
  card: Marked | undefined,
  {
    busy,
    last,
    save,
  }: {
    busy: boolean;
    /** What the button says once nothing is left to mark. */
    last: string;
    save: (question: number, right: boolean, why: Miss | null) => Promise<boolean>;
  },
) {
  const [picked, setPicked] = useState<number | null>(null);
  const open = card ? readScorecard(card).open : [];
  const at = card ? (picked ?? open[0] ?? null) : null;
  return {
    at,
    setPicked,
    next:
      picked === null || busy
        ? null
        : { text: open.length ? "Next question" : last, go: () => setPicked(null) },
    onMark: async (right: boolean, why: Miss | null) => {
      if (at === null) return;
      // Stay on this question until its mark is saved, and longer if it still needs a reason.
      setPicked(at);
      if ((await save(at, right, why)) && (right || why)) setPicked(null);
    },
  };
}

const stateOf = (q: Question, tries: number) => {
  const last = q.marks.at(-1);
  if (last?.right) return "right";
  return last && q.marks.length === tries ? "wrong" : "open";
};

/** One cell per question. Each opens its question, so a mark can be checked or corrected. */
export function Cells({
  card,
  at,
  onPick,
}: {
  card: Marked;
  at: number | null;
  onPick: (i: number) => void;
}) {
  const half = Math.ceil(card.questions.length / 2);
  return (
    <ol className="score-cells" aria-label="Questions">
      {card.questions.map((q, i) => {
        const state = stateOf(q, card.tries);
        const column = (i % half) * 2 + (i < half ? 1 : 2);
        return (
          <li
            key={q.ask}
            data-low={i < half ? undefined : ""}
            style={
              {
                "--i": i,
                gridColumn: `${column} / span 2`,
                gridRow: i < half ? 1 : 2,
              } as CSSProperties
            }
          >
            <button
              type="button"
              data-state={state}
              aria-current={i === at ? "true" : undefined}
              aria-label={`Question ${i + 1}: ${
                state === "open" ? (q.marks.length ? "to ask again" : "not asked yet") : outcome(q)
              }`}
              onClick={() => onPick(i)}
            >
              <svg viewBox="0 0 52 58" aria-hidden="true">
                <polygon points={hexagon(26, 29, 26)} />
                {state === "right" ? <path d="M18 24.5 24 30.5 35 18.5" /> : null}
                {state === "wrong" ? <path d="M20.5 18.5 31.5 29.5 M31.5 18.5 20.5 29.5" /> : null}
                <text x="26" y={state === "open" ? 35 : 47} textAnchor="middle">
                  {i + 1}
                </text>
              </svg>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function Ask({
  card,
  at,
  note,
  busy,
  next,
  onMark,
}: {
  card: Marked;
  at: number;
  note: string;
  busy: boolean;
  next: { text: string; go: () => void } | null;
  onMark: (right: boolean, why: Miss | null) => void;
}) {
  const q = card.questions[at];
  if (!q) return null;
  const mark = q.marks[card.tries - 1];
  return (
    <div className="score-ask">
      <div aria-live="polite">
        <p className="sub">
          Question {at + 1} of {card.questions.length}
          {card.tries > 1 ? `, ${tryName(card.tries)}` : ""}
        </p>
        <p className="score-q" key={q.ask}>
          {q.ask}
        </p>
      </div>
      {isAsked(q, card.tries) ? (
        <fieldset className="score-mark" aria-label="Was Axon's answer right?">
          <button
            type="button"
            data-mark="right"
            aria-pressed={mark?.right === true}
            disabled={busy}
            onClick={() => onMark(true, null)}
          >
            <Check size={20} aria-hidden /> Right
          </button>
          <button
            type="button"
            data-mark="wrong"
            aria-pressed={mark?.right === false}
            disabled={busy}
            onClick={() => onMark(false, null)}
          >
            <X size={20} aria-hidden /> Wrong
          </button>
        </fieldset>
      ) : (
        <p>{outcome(q)}, so it isn't asked again.</p>
      )}
      {mark?.right === false ? (
        <fieldset className="score-why" aria-label="Why was it wrong?">
          <span>Why?</span>
          {MISSES.map(([why, name]) => (
            <button
              key={why}
              type="button"
              className="btn btn-sm"
              aria-pressed={mark.why === why}
              disabled={busy}
              onClick={() => onMark(false, why)}
            >
              {name}
            </button>
          ))}
        </fieldset>
      ) : null}
      <div className="score-foot">
        <span className="sub">{note}</span>
        {next ? (
          <button type="button" className="btn btn-sm" onClick={next.go}>
            {next.text}
          </button>
        ) : null}
      </div>
    </div>
  );
}
