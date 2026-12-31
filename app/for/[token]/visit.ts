"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { About } from "../../../domain/answers";
import { askAgainOn, type PageAnswer } from "../../../domain/customerPage";
import { whoAmI } from "../../_lib/visitor";

type Talk = NonNullable<FunctionReturnType<typeof api.pages.thread>>;
export type Asked = Talk["questions"][number];

/** What one visitor has said here, and what they can do. */
export interface Visit {
  /** Missing while it loads. */
  talk: Talk | undefined;
  answer(answer: PageAnswer, wait: number | null, note: string | null): Promise<unknown>;
  share(): Promise<unknown>;
  ask(text: string, instead?: Asked["id"]): Promise<unknown>;
  passOn(id: Asked["id"]): Promise<unknown>;
}

export function useVisit(token: string): Visit {
  const [who] = useState(whoAmI);
  const talk = useQuery(api.pages.thread, { token, who });
  const visit = useMutation(api.pages.visit);
  const answer = useMutation(api.pages.answer);
  const share = useMutation(api.pages.share);
  const ask = useMutation(api.pages.ask);
  const passOn = useMutation(api.pages.passOn);
  useEffect(() => {
    // They can still read the page when this doesn't get through.
    visit({ token, who }).catch(() => undefined);
  }, [visit, token, who]);
  return {
    talk: talk ?? undefined,
    answer: (a, wait, note) => answer({ token, who, answer: a, wait, note }),
    share: () => share({ token, who }),
    ask: (text, instead) => ask({ token, who, text, ...(instead ? { instead } : {}) }),
    passOn: (id) => passOn({ token, who, id }),
  };
}

/** The same page for the person who is about to send it. Nothing leaves the browser. */
export function usePreview(about: About): Visit {
  const [talk, setTalk] = useState<Talk>({ answer: null, again: null, note: null, questions: [] });
  const change = (id: Asked["id"] | undefined, to: Partial<Asked>) =>
    talk.questions.map((q) => (q.id === id ? { ...q, ...to } : q));
  return {
    talk,
    answer: async (answer, wait, note) =>
      setTalk({ ...talk, answer, note, again: wait ? askAgainOn(Date.now(), wait) : null }),
    share: async () => undefined,
    ask: async (text, instead) => {
      // Big, and customers never need it: for them the server answers.
      const { answer, asButtons } = await import("../../../domain/answers");
      const { say, pass, next } = answer(text, about);
      setTalk({
        ...talk,
        questions: [
          ...change(instead, { status: "answered", said: [], next: [] }),
          {
            id: String(talk.questions.length) as Id<"pageQuestions">,
            text,
            said: say,
            next: asButtons(next, about),
            status: pass ? "waiting" : "answered",
            reply: null,
          },
        ],
      });
    },
    passOn: async (id) => setTalk({ ...talk, questions: change(id, { status: "waiting" }) }),
  };
}
