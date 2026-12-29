"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Database, KeyRound, ShieldCheck, UserCheck } from "lucide-react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { READY, type ReadyKey } from "../../domain/pilot";
import { formatDay } from "../_lib/format";
import { hexagon } from "../_lib/hex";
import { Section } from "./kit";
import { useTask } from "./studio";
import { Badge } from "./ui";
import { useWorkspace } from "./Workspace";

const ICONS = { data: Database, access: KeyRound, security: ShieldCheck, scientist: UserCheck };

/** What a pilot can't begin without. A tick needs a name or a fact, so nobody ticks one off by guessing. */
export function Ready({
  organizationId,
  ready,
}: {
  organizationId: Id<"organizations">;
  ready: FunctionReturnType<typeof api.pilots.get>["ready"];
}) {
  const { workspaceId } = useWorkspace();
  const set = useMutation(api.pilots.setReady);
  const { busy, run, feedback } = useTask();
  const [editing, setEditing] = useState<ReadyKey | null>(null);
  const save = (item: ReadyKey, detail: string | null) =>
    run(item, async () => {
      await set({ workspaceId, organizationId, item, detail });
      setEditing(null);
    });
  return (
    <Section
      id="ready"
      title="Ready to start"
      action={
        <Badge tone={ready.length === READY.length ? "success" : "neutral"}>
          {ready.length} of {READY.length} ready
        </Badge>
      }
    >
      {feedback}
      <p className="muted">A pilot can't begin without these four. To tick one, say who or what.</p>
      <ul className="ready">
        {READY.map(({ key, title, need }) => {
          const row = ready.find((r) => r.item === key);
          const Icon = ICONS[key];
          return (
            <li key={key} data-on={row ? "" : undefined}>
              <span className="ready-mark">
                <svg viewBox="0 0 48 52" aria-hidden="true">
                  <polygon points={hexagon(24, 26, 24)} />
                  {row ? <path d="M15 26.5 21.5 33 33.5 20" /> : null}
                </svg>
                {row ? null : <Icon size={20} aria-hidden />}
              </span>
              <div>
                <h3>{title}</h3>
                {row && editing !== key ? (
                  <>
                    <p>{row.detail}</p>
                    <p className="sub">
                      Ready since {formatDay(row.at)}.{" "}
                      <button
                        type="button"
                        className="link"
                        aria-label={`Change ${title.toLowerCase()}`}
                        onClick={() => setEditing(key)}
                      >
                        Change
                      </button>
                    </p>
                  </>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void save(key, String(new FormData(e.currentTarget).get("detail")));
                    }}
                  >
                    <label className="field">
                      <span>{need}</span>
                      <input
                        name="detail"
                        required
                        maxLength={200}
                        autoComplete="off"
                        defaultValue={row?.detail}
                      />
                    </label>
                    <div className="row">
                      <button type="submit" className="btn btn-sm" disabled={busy !== null}>
                        {row ? "Update" : "Tick it"}
                      </button>
                      {row ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busy !== null}
                          onClick={() => save(key, null)}
                        >
                          Not ready
                        </button>
                      ) : null}
                    </div>
                  </form>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
