"use client";

import { useState } from "react";
import { AccountNotes, NOTE_MAX, type NoteView } from "./AccountNotes";

/**
 * Fixture-preview notes: the same component with state held in this page only. It starts empty (nothing
 * is invented for a real organization) and applies the same limits so the interaction can be reviewed.
 * Nothing is saved; the signed-in workspace stores notes through `convex/notes.ts`.
 */
export function PreviewAccountNotes() {
  const [notes, setNotes] = useState<NoteView[]>([]);
  const [tick, setTick] = useState(() => Date.now());
  const next = () => {
    setTick((t) => t + 86_400_000);
    return tick + 86_400_000;
  };
  const check = (body: string): string | null =>
    body.trim().length === 0
      ? "Write something before saving."
      : body.trim().length > NOTE_MAX
        ? `Notes are limited to ${NOTE_MAX} characters.`
        : null;
  const ordered = [...notes].sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1));
  return (
    <AccountNotes
      notes={ordered}
      canAdd
      previewNote="Preview: notes live in this page only and are not saved."
      onAdd={async (body) => {
        const bad = check(body);
        if (bad) return bad;
        const at = next();
        setNotes((n) => [
          ...n,
          {
            id: `p${n.length + 1}-${at}`,
            body: body.trim(),
            authorName: "You (preview)",
            createdAt: at,
            updatedAt: at,
            canChange: true,
          },
        ]);
        return null;
      }}
      onUpdate={async (id, body) => {
        const bad = check(body);
        if (bad) return bad;
        const at = next();
        setNotes((n) =>
          n.map((x) => (x.id === id ? { ...x, body: body.trim(), updatedAt: at } : x)),
        );
        return null;
      }}
      onRemove={async (id) => {
        setNotes((n) => n.filter((x) => x.id !== id));
        return null;
      }}
    />
  );
}
