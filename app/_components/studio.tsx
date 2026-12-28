"use client";

import {
  Ban,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  ExternalLink,
  Eye,
  Loader,
  Star,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, type ReactNode, useCallback, useLayoutEffect, useRef, useState } from "react";
import { human } from "../../domain/stages";
import { LABELS, ORG_TYPES } from "../../domain/taxonomy";
import { safeHttpUrl } from "../_lib/format";
import { Toast } from "./kit";
import { Badge, Notice, Spinner, type Tone } from "./ui";
import { errorMessage } from "./Workspace";

export const label = (k: string): string => LABELS[k] ?? ORG_TYPES[k] ?? human(k);

export function Loading({ what }: { what: string }) {
  return (
    <p className="loading" role="status">
      <Spinner /> Loading {what}…
    </p>
  );
}

/** Runs one mutation at a time and reports its real outcome. */
export function useTask() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const run = useCallback(
    async <T,>(key: string, fn: () => Promise<T>, message?: string): Promise<T | undefined> => {
      setBusy(key);
      setError(null);
      setDone(null);
      try {
        const out = await fn();
        if (message) {
          setDone(message);
          setTimeout(() => setDone((d) => (d === message ? null : d)), 4000);
        }
        return out;
      } catch (e) {
        setError(errorMessage(e));
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [],
  );
  const feedback = (
    <>
      {error ? <Notice tone="error" title={error} compact /> : null}
      <Toast message={done} />
    </>
  );
  return { busy, run, feedback };
}

/** Filter state lives in the URL, so a filtered view can be reloaded, shared and returned to. */
export function useUrlState() {
  const params = useSearchParams();
  const get = (k: string) => params.get(k) ?? "";
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch))
      if (v) next.set(k, v);
      else next.delete(k);
    const q = next.toString();
    window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
  };
  return { get, set };
}

const STATUS: Record<string, { tone: Tone; Icon: typeof Star }> = {
  completed: { tone: "success", Icon: CheckCircle2 },
  approved: { tone: "success", Icon: CheckCircle2 },
  exported: { tone: "success", Icon: CheckCircle2 },
  accepted: { tone: "success", Icon: CheckCircle2 },
  eligible: { tone: "success", Icon: CheckCircle2 },
  running: { tone: "accent", Icon: Loader },
  failed: { tone: "error", Icon: CircleAlert },
  rejected: { tone: "error", Icon: Ban },
  awaiting_review: { tone: "warning", Icon: Eye },
  pending_review: { tone: "warning", Icon: Eye },
};

export function StatusBadge({ status }: { status: string }) {
  const { tone, Icon } = STATUS[status] ?? { tone: "neutral" as Tone, Icon: CircleDashed };
  return (
    <Badge tone={tone} icon={<Icon size={13} aria-hidden />}>
      {human(status)}
    </Badge>
  );
}

export function DispositionBadge({ value }: { value: string }) {
  if (value === "prospect") return null;
  return (
    <Badge tone={value === "existing_association" ? "neutral" : "warning"}>{human(value)}</Badge>
  );
}

/** Fit and coverage are separate facts and are always shown side by side. */
export function Fit({ fit, coverage }: { fit: number | null; coverage: number | null }) {
  return (
    <span className="fit-cell">
      <svg className="fit-ring" viewBox="0 0 36 36" width="34" height="34" aria-hidden="true">
        <circle cx="18" cy="18" r="15" strokeDasharray={fit === null ? "2 4" : undefined} />
        {fit === null ? null : (
          <circle
            cx="18"
            cy="18"
            r="15"
            data-arc=""
            pathLength={100}
            strokeDasharray={`${Math.max(0, Math.min(100, fit))} 100`}
            transform="rotate(-90 18 18)"
          />
        )}
      </svg>
      <span>
        <strong className="num">{fit === null ? "—" : Math.round(fit)}</strong>
        <span className="sub num">
          {coverage === null || coverage === 0
            ? "No coverage"
            : `${Math.round(coverage)}% coverage`}
        </span>
      </span>
    </span>
  );
}

export function StarButton({
  on,
  name,
  disabled,
  onClick,
}: {
  on: boolean;
  name: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="icon-btn star-btn"
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from shortlist` : `Add ${name} to shortlist`}
      disabled={disabled}
      onClick={onClick}
    >
      <Star size={17} aria-hidden />
    </button>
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

export const orgHref = (id: string, tab?: string) =>
  `/organizations/${id}${tab ? `?tab=${tab}` : ""}`;

export function OrgLink({ id, name, tab }: { id: string; name: string; tab?: string }) {
  return (
    <Link className="org-link" href={orgHref(id, tab)}>
      {name}
    </Link>
  );
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g).map((part, i) => {
    const key = `${i}-${part.slice(0, 12)}`;
    if (part.startsWith("**")) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (/^https?:/.test(part)) {
      const url = part.replace(/[.,;]+$/, "");
      return (
        <Fragment key={key}>
          <External href={url}>{url.replace(/^https?:\/\/(?:www\.)?/, "")}</External>
          {part.slice(url.length)}
        </Fragment>
      );
    }
    return part;
  });
}

/** The small Markdown subset used in proposals: paragraphs, bullets, bold and links. Never raw HTML. */
export function Prose({ text }: { text: string }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) {
      blocks.push({ list: false, lines: [] });
      continue;
    }
    const list = /^(?:[-*]|\d+\.) /.test(line);
    const last = blocks.at(-1);
    const body = list ? line.replace(/^(?:[-*]|\d+\.) /, "") : line;
    if (last && last.list === list && last.lines.length) last.lines.push(body);
    else blocks.push({ list, lines: [body] });
  }
  return (
    <>
      {blocks
        .filter((b) => b.lines.length)
        .map((b, i) =>
          b.list ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: static, ordered text
            <ul key={i}>
              {b.lines.map((l) => (
                <li key={l}>{inline(l)}</li>
              ))}
            </ul>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: static, ordered text
            <p key={i}>{inline(b.lines.join(" "))}</p>
          ),
        )}
    </>
  );
}

export function Chips({ keys, max = 4 }: { keys: string[]; max?: number }) {
  if (!keys.length) return <span className="muted">None found</span>;
  return (
    <span className="chips">
      {keys.slice(0, max).map((k) => (
        <span className="chip" key={k}>
          {label(k)}
        </span>
      ))}
      {keys.length > max ? <span className="chip-more">+{keys.length - max}</span> : null}
    </span>
  );
}

export function Select({
  name,
  value,
  onChange,
  options,
  all,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  all?: string;
}) {
  return (
    <label className="field">
      <span>{name}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {all ? <option value="">{all}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Segments<T extends string>({
  label: name,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
}) {
  const track = useRef<HTMLUListElement>(null);
  // Moves the highlight under the pressed button. Without it the button still shows its own colour.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new value changes what is measured
  useLayoutEffect(() => {
    const list = track.current;
    if (!list) return;
    const place = () => {
      const on = list.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!on) return;
      list.style.setProperty("--seg-x", `${on.offsetLeft}px`);
      list.style.setProperty("--seg-y", `${on.offsetTop}px`);
      list.style.setProperty("--seg-w", `${on.offsetWidth}px`);
      list.style.setProperty("--seg-h", `${on.offsetHeight}px`);
      list.dataset.ready = "";
    };
    place();
    const watch = new ResizeObserver(place);
    for (const el of [list, ...list.querySelectorAll("button")]) watch.observe(el);
    return () => watch.disconnect();
  }, [value]);
  return (
    <div className="seg">
      <ul aria-label={name} ref={track}>
        {options.map((o) => (
          <li key={o.value}>
            <button
              type="button"
              className={`seg-btn${o.value === value ? " seg-on" : ""}`}
              aria-pressed={o.value === value}
              onClick={() => onChange(o.value)}
            >
              {o.label}
              {o.count === undefined ? null : <span className="seg-count num">{o.count}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
