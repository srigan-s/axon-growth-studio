"use client";

import { X } from "lucide-react";
import Link from "next/link";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { formatInt } from "../_lib/format";

/** Shared design-system primitives (docs/DESIGN_SYSTEM.md). Route files compose these; they do not restyle them. */

export function PageHeader({
  title,
  sub,
  actions,
  crumbs,
  icon,
  eyebrow,
}: {
  title: string;
  sub?: ReactNode;
  actions?: ReactNode;
  crumbs?: { label: string; href?: string }[];
  icon?: ReactNode;
  /** One short amber label above the title. */
  eyebrow?: string;
}) {
  return (
    <header className="ph">
      <div className="ph-main">
        {crumbs ? (
          <nav className="crumbs" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <span key={c.label}>
                {i > 0 ? <span aria-hidden> / </span> : null}
                {c.href ? (
                  <Link href={c.href}>{c.label}</Link>
                ) : (
                  <span aria-current="page">{c.label}</span>
                )}
              </span>
            ))}
          </nav>
        ) : null}
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>
          {icon}
          {title}
        </h1>
        {sub ? <p className="ph-sub">{sub}</p> : null}
      </div>
      {actions ? <div className="ph-actions">{actions}</div> : null}
    </header>
  );
}

export type KpiItem = { value: ReactNode; label: string; hint?: string | undefined; href?: string };

/** A divided metric strip: numbers are the hierarchy, not boxes. */
export function KpiStrip({ items, label }: { items: KpiItem[]; label: string }) {
  return (
    <ul className="kpis" aria-label={label}>
      {items.map((k) => (
        <li key={k.label} className="kpi">
          <span className="kpi-body">
            <span className={`kpi-value num${typeof k.value === "string" ? " kpi-text" : ""}`}>
              {k.value}
            </span>
            <span className="kpi-label">
              {k.href ? <Link href={k.href}>{k.label}</Link> : k.label}
            </span>
            {k.hint ? <span className="kpi-hint">{k.hint}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Counts up to the real number once. Without motion, the final number is there from the start. */
export function Count({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    const start = from.current;
    if (!el || start === value || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, now - began) / 550);
      const at = Math.round(start + (value - start) * (1 - (1 - t) ** 3));
      from.current = at;
      el.textContent = formatInt(at);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    tick(began);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={ref}>{formatInt(value)}</span>;
}

export type JourneyStep = {
  value: number;
  label: string;
  hint?: string | undefined;
  href: string;
  icon: ReactNode;
};

/** The way through the studio, as connected steps with their real counts. */
export function Journey({ steps, label }: { steps: JourneyStep[]; label: string }) {
  return (
    <ol className="journey" aria-label={label}>
      {steps.map((s) => (
        <li key={s.label} data-empty={s.value === 0 ? "" : undefined}>
          <Link href={s.href}>
            <span className="journey-icon" aria-hidden="true">
              {s.icon}
            </span>
            <span className="journey-value num">
              <Count value={s.value} />
            </span>
            <span className="journey-label">{s.label}</span>
            {s.hint ? <span className="journey-hint">{s.hint}</span> : null}
          </Link>
        </li>
      ))}
    </ol>
  );
}

export function Section({
  title,
  icon,
  action,
  children,
  id,
  tone = "open",
}: {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  id?: string;
  /** "bare" drops the card, for content that is already cards. */
  tone?: "open" | "panel" | "bare";
}) {
  const hid = id ? `${id}-h` : undefined;
  return (
    <section className={tone === "open" ? "sec" : `sec sec-${tone}`} aria-labelledby={hid} id={id}>
      <div className="sec-head">
        <h2 id={hid}>
          {icon}
          {title}
        </h2>
        {action ? <div className="sec-action">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** Ring score. Unknown is never drawn as zero: pass null for an empty, dashed ring. */
export function ScoreRing({
  value,
  size = 132,
  label = "/ 100",
}: {
  value: number | null;
  size?: number;
  label?: string;
}) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value)) / 100;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 120 120"
        width={size}
        height={size}
        role="img"
        aria-label={value === null ? "Observed fit not shown" : `Observed fit ${value} of 100`}
      >
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="var(--raised)"
          strokeWidth="9"
          strokeDasharray={value === null ? "3 6" : undefined}
        />
        {value === null ? null : (
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="9"
            strokeLinecap="round"
            data-arc
            style={{ strokeDasharray: `${c * pct} ${c}`, "--ring-c": c } as CSSProperties}
            transform="rotate(-90 60 60)"
          />
        )}
      </svg>
      <div className="ring-label">
        <span className="ring-value num">{value === null ? "—" : value}</span>
        <span className="ring-sub">{label}</span>
      </div>
    </div>
  );
}

/** Horizontal meter. `value` null renders an empty hatched track (unknown), never a zero bar. */
export function Meter({
  value,
  max = 100,
  tone = "accent",
  label,
}: {
  value: number | null;
  max?: number;
  tone?: "accent" | "success" | "warning" | "neutral";
  label: string;
}) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <span
      className={`meter meter-${tone}${value === null ? " meter-unknown" : ""}`}
      role="img"
      aria-label={value === null ? `${label}: unknown` : `${label}: ${value} of ${max}`}
    >
      <span style={{ width: `${pct}%` }} />
    </span>
  );
}

/** Right-hand evidence drawer. Escape and the close button dismiss it; focus moves in and returns. */
export function Drawer({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="drawer-wrap">
      <button
        type="button"
        className="drawer-scrim"
        aria-label="Close evidence details"
        onClick={onClose}
      />
      <div
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        tabIndex={-1}
      >
        <div className="drawer-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
      </div>
    </div>
  );
}

export function Toast({
  message,
  tone = "success",
}: {
  message: string | null;
  tone?: "success" | "warning";
}) {
  if (!message) return null;
  return (
    <output className={`toast toast-${tone}`} aria-live="polite">
      {message}
    </output>
  );
}

/** Loaded from Mirror Physics' site rather than copied. It gives way to the text when it can't load. */
export function Picture({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  return broken ? null : (
    <span className="demo-picture">
      {/* biome-ignore lint/performance/noImgElement: resizing it here would mean storing a copy. */}
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    </span>
  );
}
