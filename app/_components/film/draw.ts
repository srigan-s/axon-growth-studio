/** Canvas helpers for the demo video. Every frame is worked out from a time in seconds, so it can be repeated exactly. */
export type Ctx = CanvasRenderingContext2D;
export const W = 1920;
export const H = 1080;
export const M = 96;

export const INK = {
  canvas: "#edf2fb",
  white: "#ffffff",
  border: "#d3deee",
  strong: "#aebfd8",
  text: "#0b1730",
  muted: "#43516a",
  navy: "#10203f",
  deep: "#0b1730",
  line: "#2b426f",
  blue: "#155dfc",
  sky: "#51a2ff",
  ice: "#bedbff",
  pale: "#e3eeff",
  amber: "#ff8904",
  amberInk: "#92400e",
  amberPale: "#ffefcc",
  green: "#0f8a4b",
  greenInk: "#166534",
  greenMid: "#8fdcab",
  greenPale: "#dcf7e4",
  slate: "#9fb0c9",
};

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, x: number) => a + (b - a) * x;
/** 0 to 1 over `seconds` from `from`, easing to a stop. */
export const ramp = (t: number, from: number, seconds = 0.5) =>
  1 - (1 - clamp((t - from) / seconds)) ** 3;
/** Like `ramp`, with a small overshoot. */
export const pop = (t: number, from: number, seconds = 0.45) => {
  const x = clamp((t - from) / seconds) - 1;
  return x <= -1 ? 0 : 1 + 2.4 * x ** 3 + 1.4 * x ** 2;
};

export function group(
  ctx: Ctx,
  o: { alpha?: number; x?: number; y?: number; scale?: number; at?: readonly [number, number] },
  draw: () => void,
) {
  const alpha = o.alpha ?? 1;
  if (alpha <= 0.002 || o.scale === 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(o.x ?? 0, o.y ?? 0);
  if (o.scale !== undefined && o.at) {
    ctx.translate(o.at[0], o.at[1]);
    ctx.scale(o.scale, o.scale);
    ctx.translate(-o.at[0], -o.at[1]);
  }
  draw();
  ctx.restore();
}
/** Fades something in while it rises into place. */
export function enter(ctx: Ctx, t: number, from: number, draw: () => void, dy = 28) {
  const e = ramp(t, from, 0.55);
  group(ctx, { alpha: e, y: (1 - e) * dy }, draw);
}

// Text

const FAMILY = '"Figtree Variable", "Figtree", system-ui, sans-serif';
export interface TextStyle {
  size: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
}
function setFont(ctx: Ctx, size: number, weight: number) {
  ctx.font = `${weight} ${size}px ${FAMILY}`;
  ctx.letterSpacing = size >= 56 ? `${(-size * 0.015).toFixed(1)}px` : "0px";
}
/** The app's font has to be ready before the first frame, or the canvas falls back to a system font. */
export const loadFont = () =>
  Promise.all([500, 600].map((w) => document.fonts.load(`${w} 40px "Figtree Variable"`)));

const widths = new Map<string, number>();
export function measure(ctx: Ctx, s: string, size: number, weight = 500): number {
  const key = `${size}/${weight}/${s}`;
  let w = widths.get(key);
  if (w === undefined) {
    setFont(ctx, size, weight);
    w = ctx.measureText(s).width;
    if (widths.size > 20_000) widths.clear();
    widths.set(key, w);
  }
  return w;
}
/** Measured widths are wrong once the real font arrives. */
export const forgetWidths = () => widths.clear();

export function text(ctx: Ctx, s: string, x: number, y: number, o: TextStyle) {
  setFont(ctx, o.size, o.weight ?? 500);
  ctx.fillStyle = o.color ?? INK.text;
  ctx.textAlign = o.align ?? "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(s, x, y);
}
/** Shortens to one line that fits, with an ellipsis. */
export function clip(ctx: Ctx, s: string, width: number, size: number, weight = 500): string {
  if (measure(ctx, s, size, weight) <= width) return s;
  let end = s.length;
  while (end > 1 && measure(ctx, `${s.slice(0, end).trimEnd()}…`, size, weight) > width) end--;
  return `${s.slice(0, end).trimEnd()}…`;
}
export interface TextLine {
  text: string;
  /** Where the line starts in the whole string. */
  at: number;
}
export function wrap(ctx: Ctx, s: string, width: number, size: number, weight = 500): TextLine[] {
  const lines: TextLine[] = [];
  let at = 0;
  let line = "";
  for (const word of s.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(ctx, next, size, weight) > width) {
      lines.push({ text: line, at });
      at += line.length + 1;
      line = word;
    } else line = next;
  }
  lines.push({ text: line, at });
  return lines;
}
/** The largest of `sizes` that fits in `max` lines. The smallest is cut off if even that is too long. */
export function fit(
  ctx: Ctx,
  s: string,
  o: { sizes: readonly number[]; width: number; max: number; weight?: number },
): { size: number; lines: TextLine[] } {
  let size = 0;
  let lines: TextLine[] = [];
  for (size of o.sizes) {
    lines = wrap(ctx, s, o.width, size, o.weight);
    if (
      lines.length <= o.max &&
      lines.every((l) => measure(ctx, l.text, size, o.weight) <= o.width)
    )
      return { size, lines };
  }
  const last = lines[o.max - 1];
  if (last) {
    const rest = lines
      .slice(o.max - 1)
      .map((l) => l.text)
      .join(" ");
    lines = [
      ...lines.slice(0, o.max - 1),
      { text: clip(ctx, rest, o.width, size, o.weight), at: last.at },
    ];
  }
  return { size, lines };
}
export function paragraph(
  ctx: Ctx,
  lines: readonly TextLine[],
  x: number,
  y: number,
  o: TextStyle & { leading?: number },
) {
  const step = o.size * (o.leading ?? 1.32);
  lines.forEach((l, i) => {
    text(ctx, l.text, x, y + i * step, o);
  });
  return y + lines.length * step;
}

// Shapes

export function box(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  o: { r?: number; fill?: string; stroke?: string; width?: number; dash?: number[] },
) {
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.min(o.r ?? 28, w / 2, h / 2));
  paint(ctx, o);
}
export function paint(
  ctx: Ctx,
  o: { fill?: string; stroke?: string; width?: number; dash?: number[] },
) {
  if (o.fill) {
    ctx.fillStyle = o.fill;
    ctx.fill();
  }
  if (o.stroke) {
    ctx.strokeStyle = o.stroke;
    ctx.lineWidth = o.width ?? 2;
    ctx.setLineDash(o.dash ?? []);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
export function disc(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  o: { fill?: string; stroke?: string; width?: number },
) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  paint(ctx, o);
}
const CORNERS = Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 3) * i + Math.PI / 6;
  return [Math.cos(a), Math.sin(a)] as const;
});
export function hexPath(ctx: Ctx, x: number, y: number, r: number) {
  for (const [i, [cx, cy]] of CORNERS.entries())
    if (i) ctx.lineTo(x + r * cx, y + r * cy);
    else ctx.moveTo(x + r * cx, y + r * cy);
  ctx.closePath();
}
export function hex(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  o: { fill?: string; stroke?: string; width?: number; dash?: number[] },
) {
  if (r <= 0) return;
  ctx.beginPath();
  hexPath(ctx, x, y, r);
  paint(ctx, o);
}
/** Centers of `n` touching hexagons, spiralling out from the middle, for hexagons of radius 1. */
export function spiral(n: number): { x: number; y: number }[] {
  const steps = [
    [1, 0],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [0, -1],
    [1, -1],
  ] as const;
  const out = [{ q: 0, r: 0 }];
  for (let ring = 1; out.length < n; ring++) {
    let q = 0;
    let r = -ring;
    for (const [dq, dr] of steps)
      for (let i = 0; i < ring; i++) {
        out.push({ q, r });
        q += dq;
        r += dr;
      }
  }
  return out.slice(0, n).map(({ q, r }) => ({ x: Math.sqrt(3) * (q + r / 2), y: 1.5 * r }));
}
export function pill(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  o: TextStyle & { fill: string; stroke?: string; pad?: number },
): number {
  const pad = o.pad ?? o.size * 0.7;
  const w = measure(ctx, s, o.size, o.weight) + pad * 2;
  const h = o.size * 1.8;
  const left = o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
  box(ctx, left, y - h / 2, w, h, {
    r: h / 2,
    fill: o.fill,
    ...(o.stroke ? { stroke: o.stroke } : {}),
  });
  text(ctx, s, left + pad, y + o.size * 0.35, { ...o, align: "left" });
  return w;
}
/** A tick that draws itself as `p` goes from 0 to 1. */
export function tick(ctx: Ctx, x: number, y: number, s: number, color: string, p = 1) {
  if (p <= 0) return;
  ctx.beginPath();
  ctx.moveTo(x - 0.45 * s, y + 0.02 * s);
  ctx.lineTo(x - 0.12 * s, y + 0.34 * s);
  ctx.lineTo(x + 0.48 * s, y - 0.34 * s);
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([1.4 * s * p, 3 * s]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = "butt";
}
export function person(ctx: Ctx, x: number, y: number, r: number, fill = INK.amber) {
  disc(ctx, x, y, r, { fill });
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  disc(ctx, x, y - r * 0.24, r * 0.3, { fill: INK.white });
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.72, r * 0.56, r * 0.5, 0, 0, Math.PI * 2);
  paint(ctx, { fill: INK.white });
  ctx.restore();
}
/** A dotted line with dots travelling along it, drawn as `p` goes from 0 to 1. */
export function flow(ctx: Ctx, x1: number, y: number, x2: number, t: number, p: number) {
  if (p <= 0) return;
  const gap = 18;
  const shift = (t * 40) % gap;
  for (let x = x1 + shift; x < mix(x1, x2, p) - 14; x += gap) disc(ctx, x, y, 4, { fill: INK.sky });
  if (p < 1) return;
  ctx.beginPath();
  ctx.moveTo(x2 - 14, y - 12);
  ctx.lineTo(x2, y);
  ctx.lineTo(x2 - 14, y + 12);
  ctx.lineCap = "round";
  paint(ctx, { stroke: INK.sky, width: 5 });
  ctx.lineCap = "butt";
}
