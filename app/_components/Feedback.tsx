"use client";

import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Copy, ExternalLink } from "lucide-react";
import { type CSSProperties, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { aboutThisTry, readFeedback, USE, type Use } from "../../domain/feedback";
import { tryName } from "../../domain/pilot";
import { formatDay } from "../_lib/format";
import { hexagon } from "../_lib/hex";
import { Section } from "./kit";
import { useTask } from "./studio";
import { Badge, Notice } from "./ui";
import { useWorkspace } from "./Workspace";

type Said = FunctionReturnType<typeof api.feedback.forOrg>;
type Row = Said["answers"][number];
type Card = FunctionReturnType<typeof api.pilots.get>["cards"][number];

const ANSWERS: Record<Use, string> = {
  yes: "Would keep using it",
  not_yet: "Not yet",
  no: "Wouldn't use it",
};
const TONES = { yes: "success", not_yet: "warning", no: "neutral" } as const;

/** One cell for each person who answered. */
function Voices({ answers }: { answers: Row[] }) {
  const sorted = USE.flatMap(([use]) => answers.filter((a) => a.use === use));
  return (
    <svg
      className="voices"
      width={answers.length * 34 + 2}
      height="40"
      viewBox={`0 0 ${answers.length * 34 + 2} 40`}
      aria-hidden="true"
    >
      {sorted.map((a, i) => (
        <polygon
          key={a._id}
          data-use={a.use}
          style={{ "--i": i } as CSSProperties}
          points={hexagon(18 + i * 34, 20, 17)}
        />
      ))}
    </svg>
  );
}

function Answers({ answers, onNote }: { answers: Row[]; onNote: ((ask: string) => void) | null }) {
  return (
    <ul className="said">
      {answers.map((a) => (
        <li key={a._id} data-use={a.use}>
          <div className="row">
            <Badge tone={TONES[a.use]}>{ANSWERS[a.use]}</Badge>
            <span className="sub">
              {formatDay(a.at)}, {tryName(a.tries)}
              {a.share ? "" : ", keep this from their other teams"}
            </span>
          </div>
          {a.helped ? (
            <p>
              <strong>What helped:</strong> “{a.helped}”
            </p>
          ) : null}
          {a.change ? (
            <p>
              <strong>What to change:</strong> “{a.change}”{" "}
              {onNote ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => a.change && onNote(a.change)}
                >
                  Add to field notes
                </button>
              ) : null}
            </p>
          ) : null}
          {a.helped || a.change ? null : <p className="muted">They left no comment.</p>}
        </li>
      ))}
    </ul>
  );
}

/** A private page for the people on the pilot, and what they said on it. We never send the link. */
export function Feedback({
  organizationId,
  card,
  said,
}: {
  organizationId: Id<"organizations">;
  card: Card | undefined;
  said: Said;
}) {
  const { workspaceId, roles } = useWorkspace();
  const open = useAction(api.feedback.open);
  const turnOff = useMutation(api.feedback.turnOff);
  const note = useMutation(api.asks.add);
  const { busy, run, feedback } = useTask();
  const [all, setAll] = useState(false);
  const canEdit = roles.includes("admin") || roles.includes("analyst");
  const { link } = said;
  const answers = aboutThisTry(said.answers, card);
  const earlier = said.answers.filter((a) => !answers.includes(a));
  const { yes, total, liked, mayShare } = readFeedback(answers);
  const url = link ? `${window.location.origin}/feedback/${link.token}` : "";
  const onlyHere = link !== null && /^(localhost$|127\.)/.test(window.location.hostname);
  const onNote = canEdit
    ? (ask: string) =>
        void run("note", () => note({ workspaceId, organizationId, ask }), "Added to field notes")
    : null;
  return (
    <Section
      id="feedback"
      title="Their feedback"
      action={
        link && canEdit ? (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={busy !== null}
            onClick={() =>
              run("off", () => turnOff({ workspaceId, id: link.id }), "The page is closed")
            }
          >
            Close their page
          </button>
        ) : null
      }
    >
      {feedback}
      {link ? (
        <div className="said-link">
          <label className="field">
            <span>Their private page</span>
            <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => run("copy", () => navigator.clipboard.writeText(url), "Link copied")}
            >
              <Copy size={15} aria-hidden /> Copy link
            </button>
            <a className="btn" href={url} target="_blank" rel="noreferrer">
              <ExternalLink size={15} aria-hidden /> Open it
            </a>
          </div>
          <p className="sub">
            They mark the answers there and say what they think, without an account. Anyone with the
            link can open it, so send it only to them. It closes {formatDay(link.closesAt)}.
          </p>
          {onlyHere ? (
            <Notice compact tone="warning" title="This link works only on this computer">
              Put the app online before you send it.
            </Notice>
          ) : null}
        </div>
      ) : (
        <div className="row said-start">
          <p>
            {card?.tries
              ? "Give them a private page. They mark the answers there and say what they think, without an account."
              : "Once the first try starts, give them a private page to mark the answers and say what they think."}
          </p>
          {canEdit ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null || !card?.tries}
              onClick={() => run("open", () => open({ workspaceId, organizationId }))}
            >
              {busy === "open" ? "Making it…" : "Make their page"}
            </button>
          ) : null}
        </div>
      )}
      {total ? (
        <>
          <div className="said-sum" data-liked={liked ? "" : undefined}>
            <Voices answers={answers} />
            <p className="score-big num" data-passed={liked ? "" : undefined}>
              <strong>{yes}</strong> of {total} would keep using it
            </p>
            <p>
              {liked
                ? mayShare
                  ? "They like it, and their other teams may be told how it went."
                  : "They like it, but not everyone wants their other teams told, so keep the result out of it."
                : "Not enough of them want it yet. Fix what they asked for, then ask again."}
            </p>
          </div>
          <Answers answers={answers} onNote={onNote} />
        </>
      ) : link ? (
        <p className="muted">No answers yet{card && card.tries > 1 ? " for this try" : ""}.</p>
      ) : null}
      {earlier.length ? (
        all ? (
          <>
            <h3>Earlier answers</h3>
            <Answers answers={earlier} onNote={onNote} />
          </>
        ) : (
          <button type="button" className="btn btn-sm show-all" onClick={() => setAll(true)}>
            Show {earlier.length} earlier {earlier.length === 1 ? "answer" : "answers"}
          </button>
        )
      ) : null}
    </Section>
  );
}
