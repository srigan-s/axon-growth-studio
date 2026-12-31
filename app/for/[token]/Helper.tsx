"use client";

import { ArrowUp, Clock, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { QUESTION_LENGTH } from "../../../domain/customerPage";
import { problemOf } from "../../_components/CustomerShell";
import { External, Notice, Spinner } from "../../_components/ui";
import type { Asked, Visit } from "./visit";

/** Puts the newest question at the top of what they see, so its answer is in view. */
function bringUp(item: HTMLElement) {
  const log = item.closest(".talk-log");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior = still ? "auto" : "smooth";
  // On a wide screen the conversation scrolls inside its own box, and the page stays where it is.
  if (log && getComputedStyle(log).overflowY === "auto")
    log.scrollTo({ top: item.offsetTop, behavior });
  else item.scrollIntoView({ block: "start", behavior });
}

function Said({ q }: { q: Asked }) {
  return (
    <>
      <p className="talk-q">
        <span className="sr-only">You asked: </span>
        {q.text}
      </p>
      {q.said.length ? (
        <div className="talk-a">
          {q.said.map(({ text, from }) => (
            <p key={text}>
              {text}{" "}
              {from ? (
                <span className="talk-from">
                  <External href={from.url}>{from.label}</External>
                </span>
              ) : null}
            </p>
          ))}
        </div>
      ) : null}
      {q.reply ? (
        <div className="talk-a talk-person">
          <strong>Answered by a person</strong>
          <p>{q.reply}</p>
        </div>
      ) : q.status === "waiting" ? (
        <p className="talk-wait">
          <Clock size={14} aria-hidden /> Waiting for a person
        </p>
      ) : null}
    </>
  );
}

/**
 * Answers their questions from Mirror Physics' public pages and hands the rest to a person. It sits in the page
 * instead of over it, because a phone's keyboard pushes a pop-up out of place.
 */
export function Helper({ starts, visit }: { starts: string[]; visit: Visit }) {
  const { talk } = visit;
  const section = useRef<HTMLElement>(null);
  const newest = useRef<HTMLLIElement>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [away, setAway] = useState(false);
  const talking = useRef(false);
  const asked = talk?.questions ?? [];
  const last = asked.at(-1);

  useEffect(() => {
    if (!section.current) return;
    const watch = new IntersectionObserver(([e]) => setAway(!e?.isIntersecting));
    watch.observe(section.current);
    return () => watch.disconnect();
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: it runs when a question is sent or answered.
  useEffect(() => {
    if (talking.current && newest.current) bringUp(newest.current);
  }, [sending, asked.length]);

  async function send(text: string, instead?: Asked["id"]) {
    talking.current = true;
    setSending(text);
    setProblem(null);
    try {
      await visit.ask(text, instead);
      return true;
    } catch (e) {
      setProblem(problemOf(e));
      return false;
    } finally {
      setSending(null);
    }
  }
  const unsure = last?.status === "waiting" && last.said.length > 0 && !last.said[0]?.from;
  const offers = last ? last.next : starts;

  return (
    <>
      <section
        className="sec sec-panel talk"
        id="ask"
        aria-labelledby="ask-h"
        ref={section}
        tabIndex={-1}
      >
        <h2 id="ask-h">Ask a question</h2>
        <p className="sub">
          An automated helper answers from Mirror Physics' public pages. What it doesn't know goes
          to the person who sent you this page.
        </p>
        <div className="talk-log" role="log" aria-label="Your questions">
          {asked.length || sending ? (
            <ol>
              {asked.map((q) => (
                <li key={q.id} ref={q === last && !sending ? newest : undefined}>
                  <Said q={q} />
                </li>
              ))}
              {sending ? (
                <li ref={newest}>
                  <p className="talk-q">{sending}</p>
                  <p className="talk-wait">
                    <Spinner /> Looking it up…
                  </p>
                </li>
              ) : null}
            </ol>
          ) : null}
        </div>
        {sending ? null : (
          <div className="talk-next">
            {offers.length ? (
              <>
                {last ? (
                  <h3>{unsure ? "Did you mean one of these?" : "You could also ask"}</h3>
                ) : null}
                <ul>
                  {offers.map((text) => (
                    <li key={text}>
                      <button
                        type="button"
                        disabled={!talk}
                        onClick={() => void send(text, unsure ? last?.id : undefined)}
                      >
                        {text}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {last?.status === "answered" && !last.reply && last.said.length ? (
              <button
                type="button"
                className="link"
                onClick={() =>
                  void visit.passOn(last.id).catch((e: unknown) => setProblem(problemOf(e)))
                }
              >
                Not what you meant? Ask a person
              </button>
            ) : null}
          </div>
        )}
        {problem ? <Notice tone="error" title={problem} compact /> : null}
        <form
          className="talk-form"
          onSubmit={(e) => {
            e.preventDefault();
            const input = e.currentTarget.elements.namedItem("question") as HTMLInputElement;
            const text = input.value.trim();
            if (!text || sending) return;
            input.value = "";
            // Closes the phone's keyboard, which would cover the answer.
            if (window.matchMedia("(pointer: coarse)").matches) input.blur();
            void send(text).then((sent) => {
              if (!sent) input.value ||= text;
            });
          }}
        >
          <input
            name="question"
            aria-label="Your question"
            aria-describedby="ask-note"
            placeholder="Type your question"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={QUESTION_LENGTH}
          />
          <button type="submit" aria-label="Send" disabled={!talk || sending !== null}>
            <ArrowUp size={20} aria-hidden />
          </button>
        </form>
        <p className="sub" id="ask-note">
          They can read what you ask, so please don't type anything confidential.
        </p>
      </section>
      {away ? (
        <button
          type="button"
          className="btn btn-primary talk-open"
          onClick={() => {
            section.current?.focus({ preventScroll: true });
            if (section.current) bringUp(section.current);
          }}
        >
          <MessageCircle size={18} aria-hidden /> Ask a question
        </button>
      ) : null}
    </>
  );
}
