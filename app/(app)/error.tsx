"use client";

import Link from "next/link";
import { Notice } from "../_components/ui";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="stack">
      <Notice tone="error" title="This page could not be loaded">
        It may not exist, or you may not have access to it.
      </Notice>
      <div className="row">
        <button type="button" className="btn" onClick={reset}>
          Try again
        </button>
        <Link className="btn btn-ghost" href="/organizations">
          Back to organizations
        </Link>
      </div>
    </div>
  );
}
