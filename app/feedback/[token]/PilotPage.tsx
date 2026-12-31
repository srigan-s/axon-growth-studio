"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { CHANGE_LENGTH, HELPED_LENGTH, USE, type Use } from "../../../domain/feedback";
import { readScorecard, tryName } from "../../../domain/pilot";
import { CustomerShell, Foot, NotOpen, Opening, problemOf } from "../../_components/CustomerShell";
import { Section } from "../../_components/kit";
import { Ask, Cells, useMarking } from "../../_components/Marking";
import { Notice } from "../../_components/ui";
import { hexagon } from "../../_lib/hex";
import { whoAmI } from "../../_lib/visitor";

type Pilot = NonNullable<FunctionReturnType<typeof api.feedback.read>>;
type Sent = { use: Use; helped: string; change: string; share: boolean };

/** Kept in this browser, so opening the page again shows what was sent and lets them change it. */
function remembered(key: string): Sent | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as Sent | null;
  } catch {
    return null;
  }
}

function Verdict({ token, pilot }: { token: string; pilot: Pilot }) {
  const send = useMutation(api.feedback.send);
  const key = `axon-pilot-${pilot.card}-${pilot.tries}`;
  const [before, setBefore] = useState<Sent | null>(null);
  const [use, setUse] = useState<Use | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const known = remembered(key);
    setBefore(known);
    setUse(known?.use ?? null);
    setSent(Boolean(known));
  }, [key]);

  async function submit(form: HTMLFormElement) {
    if (!use) return;
    const data = new FormData(form);
    const answer: Sent = {
      use,
      helped: String(data.get("helped") ?? ""),
      change: String(data.get("change") ?? ""),
      share: data.get("share") === "on",
    };
    setBusy(true);
    setProblem(null);
    try {
      const { card, tries } = pilot;
      await send({ token, card, tries, who: whoAmI(), ...answer });
      try {
        localStorage.setItem(key, JSON.stringify(answer));
      } catch {
        // Without storage they can still send. They just won't see it again after a reload.
      }
      setBefore(answer);
      setSent(true);
    } catch (e) {
      setProblem(problemOf(e));
    } finally {
      setBusy(false);
    }
  }
  if (sent)
    return (
      <div className="told" role="status">
        <svg viewBox="0 0 48 52" aria-hidden="true">
          <polygon points={hexagon(24, 26, 24)} />
          <path d="M15 26.5 21.5 33 33.5 20" />
        </svg>
        <h2>Thank you</h2>
        <p>
          {use === "yes"
            ? "Next, we can look at which of your other teams it would help."
            : "Next, we fix what you asked for and ask you to look again."}
        </p>
        <button type="button" className="btn btn-sm" onClick={() => setSent(false)}>
          Change my answer
        </button>
      </div>
    );
  return (
    <Section title="What did you think?" id="verdict">
      <form
        className="told-form"
        key={before ? "again" : "first"}
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <fieldset>
          <legend>Would you keep using it?</legend>
          <div className="told-use">
            {USE.map(([value, name]) => (
              <button
                key={value}
                type="button"
                data-use={value}
                aria-pressed={use === value}
                onClick={() => setUse(value)}
              >
                {name}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="field">
          <span>What helped most?</span>
          <textarea
            name="helped"
            rows={2}
            maxLength={HELPED_LENGTH}
            defaultValue={before?.helped ?? ""}
          />
        </label>
        <label className="field">
          <span>What is the one thing to change?</span>
          <input
            name="change"
            autoComplete="off"
            maxLength={CHANGE_LENGTH}
            defaultValue={before?.change ?? ""}
          />
        </label>
        <label className="check">
          <input name="share" type="checkbox" defaultChecked={before?.share ?? false} />
          <span>You may show this result and what I wrote to our other teams.</span>
        </label>
        {problem ? <Notice tone="error" title={problem} compact /> : null}
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={!use || busy}>
            {busy ? "Sending…" : "Send"}
          </button>
          <span className="sub">
            {use
              ? "Leave out names and anything confidential."
              : "Choose yes, not yet or no first."}
          </span>
        </div>
      </form>
    </Section>
  );
}

function Open({ token, pilot }: { token: string; pilot: Pilot }) {
  const mark = useMutation(api.feedback.mark);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { target, done, right, open } = readScorecard(pilot);
  const of = pilot.questions.length;
  const { at, setPicked, next, onMark } = useMarking(pilot, {
    busy,
    last: "Go on",
    save: async (question, isRight, why) => {
      setBusy(true);
      setProblem(null);
      try {
        const { card, tries } = pilot;
        await mark({ token, card, tries, question, right: isRight, why });
        return true;
      } catch (e) {
        setProblem(problemOf(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
  });
  return (
    <>
      <h1>Axon pilot at {pilot.company}</h1>
      <p className="told-lead">
        {done
          ? `All ${of} are marked. ${right} were right, and the target was ${target}.`
          : pilot.tries > 1
            ? `This is the ${tryName(pilot.tries)}. Mark the ${open.length === 1 ? "answer" : "answers"} it got wrong last time.`
            : "You wrote these questions and you know the answers. Did Axon get each one right?"}
      </p>
      {problem ? <Notice tone="error" title={problem} compact /> : null}
      {at === null ? null : (
        <Ask
          card={pilot}
          at={at}
          note="You decide. Being strict helps most."
          busy={busy}
          next={next}
          onMark={onMark}
        />
      )}
      <div className="told-cells">
        <Cells card={pilot} at={at} onPick={setPicked} />
        {done ? null : (
          <p className="sub">
            {right} right so far, {open.length} still to mark. The target is {target} of {of}.
          </p>
        )}
      </div>
      {done && at === null ? (
        <Verdict key={`${pilot.card}-${pilot.tries}`} token={token} pilot={pilot} />
      ) : null}
    </>
  );
}

function Loaded({ token }: { token: string }) {
  const pilot = useQuery(api.feedback.read, { token });
  if (pilot === undefined) return <Opening />;
  if (!pilot) return <NotOpen />;
  return <Open token={token} pilot={pilot} />;
}

/** What a scientist on the pilot sees. No account, no menu, and nothing about how we score companies. */
export function PilotPage({ token }: { token: string }) {
  return (
    <CustomerShell>
      <Loaded token={token} />
      <Foot />
    </CustomerShell>
  );
}
