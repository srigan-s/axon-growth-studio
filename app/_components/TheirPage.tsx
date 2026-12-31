"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Eye, MessageCircle, Send } from "lucide-react";
import { type ReactNode, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { REPLY_LENGTH, theirAnswer } from "../../domain/customerPage";
import { SCRIPTS } from "../../domain/film-script";
import { formatDate, formatDay } from "../_lib/format";
import { hexagon } from "../_lib/hex";
import { Section } from "./kit";
import { PrivateLink } from "./PrivateLink";
import { Loading, useTask } from "./studio";
import { Badge } from "./ui";
import { useWorkspace } from "./Workspace";

type Theirs = FunctionReturnType<typeof api.pages.forOrg>;
type Question = Theirs["questions"][number];

const ANSWERS = {
  yes: ["success", "Yes, let's try it"],
  later: ["warning", "Not now"],
  no: ["neutral", "Don't ask again"],
} as const;
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function Mark({ on, icon }: { on: boolean; icon: ReactNode }) {
  return (
    <span className="ready-mark">
      <svg viewBox="0 0 48 52" aria-hidden="true">
        <polygon points={hexagon(24, 26, 24)} />
        {on ? <path d="M15 26.5 21.5 33 33.5 20" /> : null}
      </svg>
      {on ? null : icon}
    </span>
  );
}

/** What came back, in the order it happens: they open it, they ask, they answer. */
function CameBack({ data }: { data: Theirs }) {
  const { page, answers, questions } = data;
  const waiting = questions.filter((q) => q.status === "waiting").length;
  const best = theirAnswer(answers.map((a) => a.answer));
  const again = best === "later" && answers.find((a) => a.answer === "later")?.again;
  return (
    <ul className="ready" data-three="">
      <li data-on={page?.firstAt ? "" : undefined}>
        <Mark on={Boolean(page?.firstAt)} icon={<Eye size={20} aria-hidden />} />
        <div>
          <h3>{page?.firstAt ? "Opened" : "Not opened yet"}</h3>
          <p>
            {page?.firstAt
              ? `${formatDay(page.firstAt)}, on ${some(page.people, "device")}${page.shared ? ", and passed to a colleague" : ""}`
              : "This changes when somebody opens the link."}
          </p>
        </div>
      </li>
      <li data-on={questions.length && !waiting ? "" : undefined}>
        <Mark
          on={questions.length > 0 && !waiting}
          icon={<MessageCircle size={20} aria-hidden />}
        />
        <div>
          <h3>{questions.length ? some(questions.length, "question") : "No questions yet"}</h3>
          <p>
            {waiting
              ? `${waiting} ${waiting === 1 ? "waits" : "wait"} for your answer.`
              : questions.length
                ? "All answered."
                : "The page answers what it can and passes on the rest."}
          </p>
        </div>
      </li>
      <li data-on={best === "yes" ? "" : undefined}>
        <Mark on={best === "yes"} icon={<Send size={20} aria-hidden />} />
        <div>
          <h3>{best ? ANSWERS[best][1] : "No answer yet"}</h3>
          <p>
            {best === "yes"
              ? "The pilot can start."
              : again
                ? `Ask them again on ${formatDate(again)}.`
                : best
                  ? "Their answer is below."
                  : "Their step moves by itself when they answer."}
          </p>
        </div>
      </li>
    </ul>
  );
}

function Asked({ q, children }: { q: Question; children?: ReactNode }) {
  return (
    <li>
      <p>
        <strong>“{q.text}”</strong>
      </p>
      <p className="sub">
        Asked {formatDay(q.at)}.{" "}
        {q.said
          ? `The page said: ${q.said}`
          : q.reply
            ? null
            : "They picked another question instead."}
      </p>
      {q.reply ? (
        <p>
          <strong>You:</strong> {q.reply}
        </p>
      ) : null}
      {children}
    </li>
  );
}

/** One private link with their video, their demo and three buttons. What they do there shows up here. */
export function TheirPage({
  organizationId,
  capabilityKey,
}: {
  organizationId: Id<"organizations">;
  /** The video picked above, which a new page gets. Without one, only what already came back is left to show. */
  capabilityKey: string | null;
}) {
  const { workspaceId, roles } = useWorkspace();
  const data = useQuery(api.pages.forOrg, { workspaceId, organizationId });
  const open = useAction(api.pages.open);
  const turnOff = useMutation(api.pages.turnOff);
  const reply = useMutation(api.pages.reply);
  const { busy, run, feedback } = useTask();
  const [all, setAll] = useState(false);
  const canEdit = roles.includes("admin") || roles.includes("analyst");
  const page = data?.page;
  const waiting = data?.questions.filter((q) => q.status === "waiting") ?? [];
  const settled = data?.questions.filter((q) => q.status !== "waiting") ?? [];
  if (!capabilityKey && !page) return null;
  return (
    <Section
      id="page"
      title="Their page"
      action={
        page?.open && canEdit ? (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={busy !== null}
            onClick={() =>
              run("off", () => turnOff({ workspaceId, id: page.id }), "The page is closed")
            }
          >
            Close their page
          </button>
        ) : null
      }
    >
      {feedback}
      {!data ? (
        <Loading what="their page" />
      ) : page?.open && page.shows ? (
        <PrivateLink
          label="Their private page"
          path={`/for/${page.token}`}
          ours={
            <a
              className="btn"
              href={`/for/${page.token}?preview`}
              target="_blank"
              rel="noreferrer noopener"
            >
              <Eye size={15} aria-hidden /> See it first
            </a>
          }
          scan="Scan it to open their page on a phone. That counts as them opening it."
        >
          {page.shows === capabilityKey
            ? null
            : `It shows the video about ${SCRIPTS[page.shows]?.spoken}. `}
          Put the link in your message. Anyone who has it can open the page, so send it only to
          them. It closes {formatDay(page.closesAt)}.
        </PrivateLink>
      ) : (
        <div className="row said-start">
          <p>
            {page?.open
              ? "Their link shows nothing now, because no match is left to show them."
              : page
                ? "Their page is closed, so the old link no longer works."
                : "Send one private link instead of a file. It has this video, the Axon demo that fits their work, three buttons to answer you, and an assistant for their questions. It works on their phone."}
          </p>
          {canEdit && capabilityKey ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() =>
                run("open", () => open({ workspaceId, organizationId, capabilityKey }))
              }
            >
              {busy === "open" ? "Making it…" : page ? "Make a new page" : "Make their page"}
            </button>
          ) : null}
        </div>
      )}
      {page && data ? <CameBack data={data} /> : null}
      {waiting.length ? (
        <>
          <h3>Waiting for your answer</h3>
          <ul className="said">
            {waiting.map((q) => (
              <Asked key={q.id} q={q}>
                {canEdit ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = String(new FormData(e.currentTarget).get("reply"));
                      void run(
                        q.id,
                        () => reply({ workspaceId, id: q.id, reply: text }),
                        "Your answer is on their page",
                      );
                    }}
                  >
                    <label className="field">
                      <span>Your answer</span>
                      <textarea name="reply" required rows={3} maxLength={REPLY_LENGTH} />
                    </label>
                    <button
                      type="submit"
                      className="btn btn-sm btn-primary"
                      disabled={busy !== null}
                    >
                      Answer on their page
                    </button>
                  </form>
                ) : null}
              </Asked>
            ))}
          </ul>
        </>
      ) : null}
      {data?.answers.length ? (
        <>
          <h3>What they answered</h3>
          <ul className="said">
            {data.answers.map((a) => (
              <li key={a.id}>
                <div className="row">
                  <Badge tone={ANSWERS[a.answer][0]}>{ANSWERS[a.answer][1]}</Badge>
                  <span className="sub">
                    {formatDay(a.at)}
                    {a.again ? `, ask again on ${formatDate(a.again)}` : ""}
                  </span>
                </div>
                {a.note ? (
                  <p>
                    <strong>Try first:</strong> “{a.note}”
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {settled.length ? (
        all ? (
          <>
            <h3>Answered questions</h3>
            <ul className="said">
              {settled.map((q) => (
                <Asked key={q.id} q={q} />
              ))}
            </ul>
          </>
        ) : (
          <button type="button" className="btn btn-sm show-all" onClick={() => setAll(true)}>
            Show {some(settled.length, "answered question")}
          </button>
        )
      ) : null}
    </Section>
  );
}
