"use client";

import { ExternalLink, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LATER, NOTE_LENGTH, type PageAnswer, SIGN_UP } from "../../../domain/customerPage";
import { problemOf } from "../../_components/CustomerShell";
import { Section } from "../../_components/kit";
import { LinkBox } from "../../_components/LinkBox";
import { Notice } from "../../_components/ui";
import { formatDate } from "../../_lib/format";
import { hexagon } from "../../_lib/hex";
import type { Visit } from "./visit";

/** Whether they want to try it. The person who sent the page sees the answer at once. */
export function Answer({ visit }: { visit: Visit }) {
  const { talk } = visit;
  const [changing, setChanging] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  const answer = changing ? null : (talk?.answer ?? null);
  const off = busy || !talk;

  // The button they pressed is gone, so a keyboard or a screen reader goes on from what replaced it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: it runs when what they see changes.
  useEffect(() => {
    if (pressed.current) box.current?.focus();
    pressed.current = false;
  }, [answer, talk?.again]);

  async function say(to: PageAnswer, wait: number | null = null, note: string | null = null) {
    setBusy(true);
    setProblem(null);
    pressed.current = true;
    try {
      await visit.answer(to, wait, note);
      setChanging(false);
    } catch (e) {
      pressed.current = false;
      setProblem(problemOf(e));
    } finally {
      setBusy(false);
    }
  }
  function share() {
    setSharing(true);
    const url = window.location.href.replace(/[?#].*/, "");
    // A phone has its own way to pass on a link. Closing it isn't a mistake.
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches)
      navigator.share({ title: document.title, url }).catch(() => undefined);
    visit.share().catch(() => undefined);
  }
  const colleague = (
    <button type="button" className={answer ? "btn" : undefined} onClick={share}>
      {answer ? <Users size={15} aria-hidden /> : null} Ask a colleague
    </button>
  );

  return (
    <Section title="Would you like to try it?" id="answer">
      {answer === null ? (
        <>
          <p className="for-free">
            The first one to two weeks are free, on public data, with no commitment.
          </p>
          <div className="told-use for-ask">
            <button type="button" data-yes disabled={off} onClick={() => say("yes")}>
              Yes, let's try it
            </button>
            <button type="button" disabled={off} onClick={() => say("later")}>
              Not now
            </button>
            {colleague}
          </div>
        </>
      ) : (
        <div className="told" data-answer={answer} role="status" ref={box} tabIndex={-1}>
          {answer === "yes" ? (
            <>
              <svg viewBox="0 0 48 52" aria-hidden="true">
                <polygon points={hexagon(24, 26, 24)} />
                <path d="M15 26.5 21.5 33 33.5 20" />
              </svg>
              <h3>Great, let's try it</h3>
              <p>The person who sent you this page can see your answer now.</p>
              {talk?.note ? (
                <p>
                  You'd like Axon to try this first: <strong>“{talk.note}”</strong>
                </p>
              ) : (
                <form
                  className="for-note"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const note = String(new FormData(e.currentTarget).get("note") ?? "").trim();
                    if (note) void say("yes", null, note);
                  }}
                >
                  <label className="field">
                    <span>What should Axon try first?</span>
                    <input
                      name="note"
                      autoComplete="off"
                      maxLength={NOTE_LENGTH}
                      enterKeyHint="send"
                      aria-describedby="for-note-hint"
                    />
                  </label>
                  <button type="submit" className="btn btn-primary" disabled={off}>
                    Send
                  </button>
                  <p className="sub" id="for-note-hint">
                    You don't have to answer this. Leave out anything confidential.
                  </p>
                </form>
              )}
              <p>
                You can also{" "}
                <a className="ext" href={SIGN_UP} target="_blank" rel="noreferrer noopener">
                  start on Axon's own site <ExternalLink size={12} aria-hidden />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>{" "}
                right away.
              </p>
            </>
          ) : answer === "no" ? (
            <>
              <h3>Okay, we won't ask again</h3>
              <p>Thank you for telling us.</p>
            </>
          ) : talk?.again ? (
            <>
              <h3>Thank you for telling us</h3>
              <p>We'll ask again around {formatDate(talk.again)}.</p>
            </>
          ) : (
            <>
              <h3>That's fine. When should we ask again?</h3>
              <div className="for-later">
                {LATER.map(([days, name]) => (
                  <button
                    key={days}
                    type="button"
                    className="btn"
                    disabled={off}
                    onClick={() => say("later", days)}
                  >
                    {name}
                  </button>
                ))}
                <button type="button" className="btn" disabled={off} onClick={() => say("no")}>
                  Please don't ask again
                </button>
              </div>
            </>
          )}
          <div className="for-more">
            <button type="button" className="btn btn-ghost" onClick={() => setChanging(true)}>
              Change my answer
            </button>
            {answer === "no" ? null : colleague}
          </div>
        </div>
      )}
      {problem ? <Notice tone="error" title={problem} compact /> : null}
      {sharing ? (
        <LinkBox
          label="Send a colleague this link"
          url={window.location.href.replace(/[?#].*/, "")}
        >
          <p className="sub">
            They see the same page and need no account. They can't see what you asked or answered.
          </p>
        </LinkBox>
      ) : null}
    </Section>
  );
}
