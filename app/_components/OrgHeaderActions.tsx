"use client";

import { ArrowRight, Star } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

/**
 * The organization header actions: one parent row holding the shortlist toggle and the primary
 * action. The signed-in page and the fixture preview both render this component and its CSS, so a
 * preview screenshot shows the live layout.
 */
export function OrgHeaderActions({
  shortlist,
  primaryHref,
  primaryLabel,
  next,
}: {
  shortlist: ReactNode;
  primaryHref: string;
  primaryLabel: string;
  /** The next stage of the journey; when present it is the primary button, placed last. */
  next?: { href: string; label: string } | undefined;
}) {
  return (
    <div className="org-actions">
      <div className="org-actions-row">
        {shortlist}
        <Link href={primaryHref} className={next ? "btn" : "btn btn-primary"}>
          {primaryLabel}
        </Link>
        {next ? <NextStageButton href={next.href} label={next.label} /> : null}
      </div>
    </div>
  );
}

/** Moves to the next stage of the journey. Navigation only: it never gates or completes a stage. */
export function NextStageButton({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="btn btn-primary next-stage">
      Next: {label} <ArrowRight size={16} aria-hidden />
    </Link>
  );
}

export function ShortlistButton({
  on,
  busy = false,
  onToggle,
  pulse = 0,
}: {
  on: boolean;
  busy?: boolean;
  onToggle: () => void;
  /** Increase after a confirmed toggle to play the star feedback. */
  pulse?: number;
}) {
  return (
    <button type="button" className="btn" disabled={busy} aria-pressed={on} onClick={onToggle}>
      <span key={pulse} data-pulse={pulse > 0 ? "" : undefined} className="star-wrap">
        <Star size={15} aria-hidden data-star fill={on ? "currentColor" : "none"} />
      </span>
      {on ? "Remove from shortlist" : "Add to shortlist"}
    </button>
  );
}

/** Fixture preview only: toggles local state; nothing is stored. */
export function PreviewShortlist() {
  const [on, setOn] = useState(false);
  return <ShortlistButton on={on} onToggle={() => setOn((v) => !v)} />;
}
