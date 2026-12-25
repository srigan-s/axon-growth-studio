import { TriangleAlert } from "lucide-react";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Shell } from "../_components/Shell";
import { isDevPreviewEnabled, PREVIEW_DISCLOSURE } from "../_lib/devPreview";

export const dynamic = "force-dynamic";

export default function PreviewLayout({ children }: { children: ReactNode }) {
  if (!isDevPreviewEnabled()) notFound();
  return (
    <Shell
      base="/dev-preview"
      workspaceName="Fixture preview"
      userSlot={<span className="muted">Not signed in</span>}
      banner={
        <div className="preview-strip" role="note" title={PREVIEW_DISCLOSURE}>
          <TriangleAlert size={14} aria-hidden />
          <strong>Fixture-backed preview</strong>
          <span>Real CMS data and recorded research runs, read-only. Not live workspace data.</span>
        </div>
      }
    >
      {children}
    </Shell>
  );
}
