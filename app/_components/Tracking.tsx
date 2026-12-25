"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { HUMAN_ONLY_STAGES, human, STAGES, type Stage } from "../../domain/stages";
import { Select, useTask } from "./studio";
import { useWorkspace } from "./Workspace";

export type Tracked = {
  _id: Id<"organizations">;
  name: string;
  stage: Stage;
  owner: string | null;
  nextAction: string | null;
  followUpDate: string | null;
};

/** Owner, next step and stage. Saved together so one form is one decision. */
export function Tracking({ org }: { org: Tracked }) {
  const { workspaceId } = useWorkspace();
  const update = useMutation(api.organizations.updateTracking);
  const move = useMutation(api.organizations.setStage);
  const { busy, run, feedback } = useTask();
  const [stage, setStage] = useState<Stage>(org.stage);
  const [note, setNote] = useState("");
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const text = (k: string) => String(f.get(k) ?? "").trim() || null;
        void run(
          "save",
          async () => {
            await update({
              workspaceId,
              organizationId: org._id,
              owner: text("owner"),
              nextAction: text("nextAction"),
              followUpDate: text("followUpDate"),
            });
            if (stage !== org.stage)
              await move({
                workspaceId,
                organizationId: org._id,
                stage,
                note: note.trim() || null,
              });
            setNote("");
          },
          "Saved",
        );
      }}
    >
      {feedback}
      <Select
        name="Stage"
        value={stage}
        onChange={(v) => setStage(v as Stage)}
        options={STAGES.map((s) => ({ value: s, label: human(s) }))}
      />
      {stage !== org.stage ? (
        <label className="field">
          <span>Reason for the change</span>
          <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </label>
      ) : null}
      {HUMAN_ONLY_STAGES.includes(stage) && stage !== org.stage ? (
        <p className="muted small">
          This stage records something a person did. The app never sets it by itself.
        </p>
      ) : null}
      <label className="field">
        <span>Owner</span>
        <input name="owner" defaultValue={org.owner ?? ""} maxLength={120} />
      </label>
      <label className="field">
        <span>Next action</span>
        <input name="nextAction" defaultValue={org.nextAction ?? ""} maxLength={300} />
      </label>
      <label className="field">
        <span>Follow-up date</span>
        <input name="followUpDate" type="date" defaultValue={org.followUpDate ?? ""} />
      </label>
      <button type="submit" className="btn btn-primary" disabled={busy !== null}>
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
