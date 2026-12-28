"use client";

import { useRouter } from "next/navigation";
import { type CSSProperties, type KeyboardEvent, useMemo, useState } from "react";
import { hexagon } from "../_lib/hex";
import type { OrgRow } from "./OrgTable";
import { label, orgHref } from "./studio";

const STEP = 23;
const ROW = STEP * 0.866;
const ROWS = 6;
const HEIGHT = ROWS * ROW + 6;
const BANDS = [
  { key: "high", label: "Fit 75 or more", min: 75 },
  { key: "good", label: "50 to 74", min: 50 },
  { key: "some", label: "25 to 49", min: 25 },
  { key: "low", label: "Under 25", min: 0 },
  { key: "none", label: "Not scored", min: null },
  { key: "other", label: "Not a prospect", min: null },
] as const;
type Band = (typeof BANDS)[number]["key"];

function bandOf(o: OrgRow): Band {
  if (o.disposition !== "prospect") return "other";
  const fit = o.observedFit ?? null;
  if (fit === null) return "none";
  return BANDS.find((b) => b.min !== null && fit >= b.min)?.key ?? "low";
}

const score = (o: OrgRow) =>
  (o.observedFit ?? null) === null
    ? "Not scored yet"
    : `Fit ${Math.round(o.observedFit ?? 0)}, ${Math.round(o.coverage ?? 0)}% coverage`;

/** Every organization as one cell. Colour is fit, size is coverage, a dot means researched. */
export function HexMap({ orgs }: { orgs: OrgRow[] }) {
  const router = useRouter();
  const [band, setBand] = useState<Band | null>(null);
  const [active, setActive] = useState<{ id: string; x: number; y: number } | null>(null);
  const [stop, setStop] = useState(0);

  const { groups, order, counts } = useMemo(() => {
    const byType = new Map<string, OrgRow[]>();
    const counts = new Map<Band, number>();
    for (const o of orgs) {
      byType.set(o.orgType, [...(byType.get(o.orgType) ?? []), o]);
      counts.set(bandOf(o), (counts.get(bandOf(o)) ?? 0) + 1);
    }
    const rank = (o: OrgRow) => (bandOf(o) === "other" ? -2 : (o.observedFit ?? -1));
    const groups = [...byType]
      .map(([type, list]) => ({ type, list: list.sort((a, b) => rank(b) - rank(a)) }))
      .sort((a, b) => b.list.length - a.list.length);
    return { groups, order: groups.flatMap((g) => g.list), counts };
  }, [orgs]);

  const index = new Map(order.map((o, i) => [o._id as string, i]));
  const shown = active ? order[index.get(active.id) ?? -1] : undefined;

  const point = (target: Element) => {
    const cell = target.closest("[data-id]");
    const id = cell?.getAttribute("data-id");
    const frame = cell?.closest(".hexmap")?.getBoundingClientRect();
    if (!id || !cell || !frame) return setActive(null);
    const r = cell.getBoundingClientRect();
    const half = Math.min(130, frame.width / 2);
    const x = r.left + r.width / 2 - frame.left;
    setActive({ id, x: Math.max(half, Math.min(frame.width - half, x)), y: r.top - frame.top });
  };

  const move = (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowRight: ROWS, ArrowLeft: -ROWS, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(order.length - 1, stop + by));
    setStop(next);
    e.currentTarget.querySelector<SVGAElement>(`[data-id="${order[next]?._id}"]`)?.focus();
  };

  let column = 0;
  return (
    <div className="hexmap">
      <p className="muted hexmap-key">
        Each cell is one organization. Darker means a better fit, bigger means more evidence, and a
        white dot means it has been researched. Choose a cell to open it.
      </p>
      <ul className="hex-legend" aria-label="Highlight by fit">
        {BANDS.filter((b) => counts.get(b.key)).map((b) => (
          <li key={b.key}>
            <button
              type="button"
              aria-pressed={band === b.key}
              onClick={() => setBand(band === b.key ? null : b.key)}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <polygon points={hexagon(8, 8, 7)} data-band={b.key} />
              </svg>
              {b.label} <span className="num muted">{counts.get(b.key)}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: hover and arrow keys are shortcuts; every cell is a real link */}
      <div
        className="hex-groups"
        onKeyDown={move}
        onMouseOver={(e) => point(e.target as Element)}
        onMouseLeave={() => setActive(null)}
        onFocus={(e) => point(e.target)}
        onBlur={() => setActive(null)}
      >
        {groups.map((g) => {
          const columns = Math.ceil(g.list.length / ROWS);
          const first = column;
          column += columns;
          const width = columns * STEP + STEP / 2;
          return (
            <div className="hex-group" key={g.type} style={{ minWidth: width }}>
              <h3>
                {label(g.type)} <span className="num muted">{g.list.length}</span>
              </h3>
              {/* biome-ignore lint/a11y/noSvgWithoutTitle: a title would cover the cell tooltips; the heading names the group and each cell is a labelled link */}
              <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`}>
                {g.list.map((o, i) => {
                  const row = i % ROWS;
                  const col = Math.floor(i / ROWS);
                  const cx = col * STEP + (row % 2 ? STEP / 2 : 0) + STEP / 2;
                  const cy = row * ROW + STEP / 2 + 2;
                  const b = bandOf(o);
                  const size = b === "none" ? 0.42 : 0.34 + 0.2 * ((o.coverage ?? 0) / 100);
                  const at = index.get(o._id) ?? 0;
                  return (
                    <a
                      key={o._id}
                      href={orgHref(o._id)}
                      data-id={o._id}
                      data-dim={band && band !== b ? "" : undefined}
                      tabIndex={at === stop ? 0 : -1}
                      aria-label={`${o.name}: ${score(o)}`}
                      onFocus={() => setStop(at)}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        router.push(orgHref(o._id));
                      }}
                      style={{ "--i": first + col } as CSSProperties}
                    >
                      <polygon points={hexagon(cx, cy, STEP * 0.56)} className="hex-hit" />
                      <polygon points={hexagon(cx, cy, STEP * size)} data-band={b} />
                      {o.researchStatus === "completed" ? (
                        <circle cx={cx} cy={cy} r="2.6" className="hex-dot" />
                      ) : null}
                    </a>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>
      {shown && active ? (
        <div className="hex-tip" aria-hidden="true" style={{ left: active.x, top: active.y }}>
          <strong>{shown.name}</strong>
          <span>{score(shown)}</span>
          <span>{label(shown.disposition === "prospect" ? shown.stage : shown.disposition)}</span>
        </div>
      ) : null}
    </div>
  );
}
