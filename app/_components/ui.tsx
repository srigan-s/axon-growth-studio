import { AlertTriangle, CheckCircle2, CircleDashed, History, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";

type Tone = "neutral" | "success" | "warning" | "error" | "accent";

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

export function RosterStatusBadge({ status }: { status: "active" | "historical_only" }) {
  return status === "active" ? (
    <Badge tone="success" icon={<CheckCircle2 size={12} aria-hidden />}>
      Active on roster
    </Badge>
  ) : (
    <Badge tone="warning" icon={<History size={12} aria-hidden />}>
      Historical only
    </Badge>
  );
}

export function FlagValue({ value }: { value: boolean | null }) {
  if (value === null) return <span className="muted">Unknown</span>;
  return value ? <span>Yes</span> : <span className="muted">No</span>;
}

export function SnapshotStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "active":
      return (
        <Badge tone="success" icon={<CheckCircle2 size={12} aria-hidden />}>
          Active
        </Badge>
      );
    case "failed":
      return (
        <Badge tone="error" icon={<XCircle size={12} aria-hidden />}>
          Failed
        </Badge>
      );
    case "superseded":
      return <Badge icon={<History size={12} aria-hidden />}>Superseded</Badge>;
    default:
      return (
        <Badge tone="warning" icon={<CircleDashed size={12} aria-hidden />}>
          {status === "validated" ? "Validated" : "Importing"}
        </Badge>
      );
  }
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
