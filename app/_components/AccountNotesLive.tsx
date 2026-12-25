"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { AccountNotes } from "./AccountNotes";
import { errorMessage, useWorkspace } from "./Workspace";

/** Signed-in notes for one account. Every rule is enforced by `convex/notes.ts`; this only relays it. */
export function AccountNotesLive({ organizationId }: { organizationId: Id<"organizations"> }) {
  const ws = useWorkspace();
  const data = useQuery(api.notes.list, { workspaceId: ws.workspaceId, organizationId });
  const add = useMutation(api.notes.add);
  const update = useMutation(api.notes.update);
  const remove = useMutation(api.notes.remove);
  const guard = async (fn: () => Promise<unknown>): Promise<string | null> => {
    try {
      await fn();
      return null;
    } catch (e) {
      return errorMessage(e);
    }
  };
  return (
    <AccountNotes
      notes={data?.notes.map((n) => ({
        id: String(n.id),
        body: n.body,
        authorName: n.authorName,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
        canChange: n.canChange,
      }))}
      canAdd={data?.canAdd ?? false}
      onAdd={(body) => guard(() => add({ workspaceId: ws.workspaceId, organizationId, body }))}
      onUpdate={(id, body) =>
        guard(() => update({ workspaceId: ws.workspaceId, noteId: id as Id<"accountNotes">, body }))
      }
      onRemove={(id) =>
        guard(() => remove({ workspaceId: ws.workspaceId, noteId: id as Id<"accountNotes"> }))
      }
    />
  );
}
