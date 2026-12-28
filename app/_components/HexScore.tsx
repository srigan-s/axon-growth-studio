import type { CSSProperties } from "react";
import { hexagon } from "../_lib/hex";

const C = 100;
const R = 74;
const at = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(C + r * Math.cos(a)).toFixed(1)},${(C + r * Math.sin(a)).toFixed(1)}`;
};

/** The six fit scores as the six wedges of one hexagon. An unknown score is a dashed gap, not zero. */
export function HexScore({
  scores,
}: {
  scores: { key: string; name: string; score: number | null }[];
}) {
  return (
    <svg
      className="hexscore"
      viewBox="0 0 200 200"
      role="img"
      aria-label={`Fit scores: ${scores.map((s) => `${s.name} ${s.score === null ? "unknown" : Math.round(s.score)}`).join(", ")}`}
    >
      <polygon className="hexscore-frame" points={hexagon(C, C, R)} />
      <polygon className="hexscore-half" points={hexagon(C, C, R / 2)} />
      {scores.map((s, i) => {
        const from = -90 + i * 60;
        const r = s.score === null ? R - 5 : (R * Math.max(0, Math.min(100, s.score))) / 100;
        const [x, y] = at(from + 30, R + 9).split(",");
        return (
          <g key={s.key} data-hue={s.key} style={{ "--i": i } as CSSProperties}>
            <polygon
              className={s.score === null ? "hexscore-gap" : "hexscore-wedge"}
              points={`${C},${C} ${at(from, r)} ${at(from + 60, r)}`}
            />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central">
              {s.score === null ? "?" : Math.round(s.score)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
