import { AlertTriangle, ExternalLink, Info } from "lucide-react";
import type { ReactNode } from "react";
import { safeHttpUrl } from "../_lib/format";

export type Tone = "neutral" | "success" | "warning" | "error" | "accent";

/** Status is always icon + text, never colour alone. */
export function Badge({
  tone = "neutral",
  icon,
  children,
  pulse = 0,
}: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  /** Increase to play a brief confirmation; 0 never animates. */
  pulse?: number;
}) {
  return (
    <span key={pulse} className={`badge badge-${tone}`} data-pulse={pulse > 0 ? "" : undefined}>
      {icon}
      {children}
    </span>
  );
}

export function FlagValue({ value }: { value: boolean | null }) {
  if (value === null) return <span className="muted">Unknown</span>;
  return value ? <span>Yes</span> : <span className="muted">No</span>;
}

/** Busy indicator for a real in-flight operation. Decorative; the adjacent text states the status. */
export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

/** Indeterminate bar: shows that work is running, never a percentage or an estimate. */
export function IndeterminateBar() {
  return (
    <span className="progress-indeterminate" aria-hidden="true">
      <span />
    </span>
  );
}

export function Notice({
  tone = "neutral",
  title,
  children,
  compact = false,
}: {
  tone?: "neutral" | "warning" | "error";
  title: string;
  children?: ReactNode;
  /** One restrained line: title and message side by side. */
  compact?: boolean;
}) {
  const Icon = tone === "neutral" ? Info : AlertTriangle;
  return (
    <div
      className={`notice notice-${tone}${compact ? " notice-compact" : ""}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon size={16} aria-hidden />
      <div>
        <strong>{title}</strong>
        {children ? <div className="notice-body">{children}</div> : null}
      </div>
    </div>
  );
}

/** Centered empty state: optional quiet icon, a heading that says what the area is for, a short description and one action. */
export function EmptyState({
  title,
  children,
  icon,
  action,
}: {
  title: string;
  children?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      {icon ? (
        <span className="empty-icon" aria-hidden>
          {icon}
        </span>
      ) : null}
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}

export function External({ href, children }: { href: string; children: ReactNode }) {
  const url = safeHttpUrl(href);
  if (!url) return <span>{children}</span>;
  return (
    <a className="ext" href={url} target="_blank" rel="noreferrer noopener">
      {children}
      <ExternalLink size={12} aria-hidden />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
