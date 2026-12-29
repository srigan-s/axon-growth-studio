"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Plus, Repeat2 } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, Fragment, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  ASK_LENGTH,
  type AskGroup,
  askKey,
  BUILD_ONCE,
  groupAsks,
  suggestAsks,
} from "../../domain/asks";
import { formatDay, formatInt } from "../_lib/format";
import { hexagon } from "../_lib/hex";
import { Section } from "./kit";
import { Loading, OrgLink, useTask } from "./studio";
import { Badge } from "./ui";
import { useWorkspace } from "./Workspace";

type Asks = FunctionReturnType<typeof api.asks.list>;

const SHOWN = 5;
const organizations = (n: number) => `${formatInt(n)} organization${n === 1 ? "" : "s"}`;
export const askedTwice = (asks: Asks) =>
  groupAsks(asks).filter((g) => g.companies.length >= BUILD_ONCE).length;

function Names({ companies }: { companies: AskGroup["companies"] }) {
  return companies.map((c, i) => (
    <Fragment key={c.id}>
      {i === 0 ? "" : i === companies.length - 1 ? " and " : ", "}
      <OrgLink id={c.id} name={c.name} tab="history" />
    </Fragment>
  ));
}
const Once = () => (
  <Badge tone="success" icon={<Repeat2 size={14} aria-hidden />}>
    Build it once
  </Badge>
);

/** One line for each thing this organization asked for, and who else asked for the same. */
export function FieldNotes({ organizationId }: { organizationId: Id<"organizations"> }) {
  const { workspaceId } = useWorkspace();
  const asks = useQuery(api.asks.list, { workspaceId });
  const add = useMutation(api.asks.add);
  const remove = useMutation(api.asks.remove);
  const { busy, run, feedback } = useTask();
  const [typed, setTyped] = useState("");
  if (!asks) return <Loading what="field notes" />;
  const groups = groupAsks(asks);
  const theirs = asks.filter((a) => a.organizationId === organizationId);
  const others = suggestAsks(groups, organizationId, typed).slice(0, SHOWN);
  const put = (ask: string) =>
    run(
      "add",
      async () => {
        await add({ workspaceId, organizationId, ask });
        setTyped("");
      },
      "Request added",
    );
  return (
    <Section id="asks" title="Field notes" tone="panel">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void put(typed);
        }}
      >
        {feedback}
        <label className="field">
          <span>What did they ask for on the call?</span>
          <input
            required
            autoComplete="off"
            maxLength={ASK_LENGTH}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        <button type="submit" className="btn" disabled={busy !== null}>
          Add request
        </button>
      </form>
      {others.length ? (
        <div className="ask-same">
          <p className="sub">The same as one of these? Pick it, so both count together.</p>
          <ul>
            {others.map((g) => (
              <li key={g.key}>
                <button
                  type="button"
                  aria-label={`They asked for this too: ${g.ask}`}
                  disabled={busy !== null}
                  onClick={() => put(g.ask)}
                >
                  <Plus size={15} aria-hidden /> {g.ask}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <ul className="plain-list">
        {theirs.map((a) => {
          const key = askKey(a.ask);
          const also = groups
            .find((g) => g.key === key)
            ?.companies.filter((c) => c.id !== organizationId);
          return (
            <li key={a.id}>
              <p>{a.ask}</p>
              {also?.length ? (
                <p className="ask-also">
                  <Once /> Also asked by <Names companies={also} />
                </p>
              ) : null}
              <span className="sub">
                {formatDay(a.at)}{" "}
                <button
                  type="button"
                  className="link"
                  aria-label={`Remove ${a.ask}`}
                  disabled={busy !== null}
                  onClick={() => run("remove", () => remove({ workspaceId, id: a.id }))}
                >
                  Remove
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** What every organization asked for, most asked first. */
export function AskedFor({ asks }: { asks: Asks }) {
  const [all, setAll] = useState(false);
  const groups = groupAsks(asks);
  return (
    <Section id="asks" title="What customers ask for">
      <p className="muted">
        Taken from the field notes. When a second organization asks for the same thing, build it
        once for everyone.
      </p>
      {groups.length ? (
        <>
          <ol className="asked">
            {groups.slice(0, all ? undefined : SHOWN).map((g, i) => {
              const n = g.companies.length;
              return (
                <li
                  key={g.key}
                  data-once={n >= BUILD_ONCE ? "" : undefined}
                  style={{ "--i": i } as CSSProperties}
                >
                  <svg viewBox="0 0 44 48" aria-hidden="true">
                    <polygon points={hexagon(22, 24, 22)} />
                    <text x="22" y="31" textAnchor="middle">
                      {n}
                    </text>
                  </svg>
                  <div>
                    <h3>{g.ask}</h3>
                    <p className="sub">
                      {organizations(n)}: <Names companies={g.companies} />
                    </p>
                  </div>
                  {n >= BUILD_ONCE ? <Once /> : null}
                </li>
              );
            })}
          </ol>
          {groups.length > SHOWN && !all ? (
            <button type="button" className="btn show-all" onClick={() => setAll(true)}>
              Show all {groups.length} requests
            </button>
          ) : null}
        </>
      ) : (
        <p>
          Nothing written down yet. After a call, open the{" "}
          <Link className="link" href="/organizations">
            organization
          </Link>{" "}
          and add what they asked for under History.
        </p>
      )}
    </Section>
  );
}
