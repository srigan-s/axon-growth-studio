"use client";

import { useState } from "react";

/** Expandable, searchable list of participant legal names (already truncated server-side). */
export function ParticipantList({ names, truncated }: { names: string[]; truncated: boolean }) {
  const [q, setQ] = useState("");
  const shown = names.filter((n) => n.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <details className="disclosure">
      <summary>
        Show participant legal names ({names.length}
        {truncated ? "+" : ""})
      </summary>
      <div className="field">
        <label htmlFor="part-search">Search participant names</label>
        <input
          id="part-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoComplete="off"
        />
      </div>
      {shown.length === 0 ? (
        <p className="muted">No participant name matches.</p>
      ) : (
        <ul className="plain">
          {shown.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {truncated ? <p className="muted">Showing the first {names.length} alphabetically.</p> : null}
    </details>
  );
}
