import { isPaper, SUBJECTS } from "@/domain/examples";
import { captionAt, cue, type Film, type Quote, type Scene } from "@/domain/film";
import type { SceneKey } from "@/domain/film-script";
import { PUBLISHED } from "@/domain/published";
import { formatDate, formatInt } from "../../_lib/format";
import {
  box,
  type Ctx,
  clamp,
  clip,
  disc,
  enter,
  fit,
  flow,
  group,
  H,
  hex,
  hexPath,
  INK,
  M,
  measure,
  mix,
  paint,
  paragraph,
  person,
  pill,
  pop,
  ramp,
  spiral,
  text,
  tick,
  W,
  wrap,
} from "./draw";
import { pictureOf } from "./picture";

type Draw = (ctx: Ctx, film: Film, scene: Scene, t: number) => void;
const RIGHT = W - M;
const TWO_PI = Math.PI * 2;

export const FULL_TITLE = (film: Film) =>
  film.script.spoken.charAt(0).toUpperCase() + film.script.spoken.slice(1);
const lineAt = (scene: Scene, i: number) => scene.lines[i]?.start ?? scene.start;
const lineEnd = (scene: Scene, i: number) => scene.lines[i]?.end ?? scene.end;
const number = (n: number) =>
  n.toLocaleString("en-US", {
    maximumFractionDigits: n < 100 || n >= 1e6 ? 1 : 0,
    notation: n >= 1e6 ? "compact" : "standard",
  });
const span = (a: number, b: number, unit = "") =>
  a === b ? `${unit}${number(a)}` : `${unit}${number(a)} to ${unit}${number(b)}`;
const plural = (n: number, one: string) => `${number(n)} ${one}${n === 1 ? "" : "s"}`;

function heading(ctx: Ctx, scene: Scene, t: number, title: string, label?: string, own = false) {
  enter(ctx, t, scene.start + 0.1, () => {
    text(ctx, title, M, 176, { size: 60, weight: 600 });
    if (label)
      pill(ctx, label, RIGHT, 156, {
        size: 26,
        weight: 600,
        align: "right",
        color: own ? INK.greenInk : INK.amberInk,
        fill: own ? INK.greenPale : INK.amberPale,
      });
  });
}

const HIVE = { x: 1452, y: 452, r: 316 };
/** One cell for each public source. The quoted ones are spread out so they read as separate finds. */
function hive(sources: number, quotes: number) {
  const raw = spiral(Math.max(1, sources));
  const middle = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
  const [mx, my] = [middle(raw.map((c) => c.x)), middle(raw.map((c) => c.y))];
  const cells = raw.map((c) => ({ x: c.x - mx, y: c.y - my }));
  const reach = Math.max(1, ...cells.map((c) => Math.hypot(c.x, c.y) + 1));
  const quoted: number[] = [];
  for (let i = 0; i < Math.min(cells.length, quotes); i++) {
    const [x, y] = [Math.cos(i * 2.1 - 2.4) * reach * 0.55, Math.sin(i * 2.1 - 2.4) * reach * 0.55];
    const free = cells.map((c, k) => ({ k, d: Math.hypot(c.x - x, c.y - y) }));
    const best = free.filter((c) => !quoted.includes(c.k)).sort((a, b) => a.d - b.d)[0];
    if (best) quoted.push(best.k);
  }
  return { cells, r: Math.min(74, HIVE.r / reach), quoted };
}

const open: Draw = (ctx, film, scene, t) => {
  const u = t - scene.start;
  enter(ctx, u, 0.1, () =>
    text(ctx, "Where Axon could fit at", M, 330, { size: 50, color: INK.ice }),
  );
  const name = fit(ctx, film.company, {
    sizes: [136, 120, 104, 92, 80, 70, 60],
    width: 900,
    max: 2,
    weight: 600,
  });
  enter(ctx, u, 0.3, () =>
    paragraph(ctx, name.lines, M, 330 + name.size * 1.08, {
      size: name.size,
      weight: 600,
      color: INK.white,
      leading: 1.08,
    }),
  );
  const y = 330 + name.size * 1.08 * name.lines.length + 92;
  enter(ctx, u, 0.7, () => {
    const w = pill(ctx, FULL_TITLE(film), M, y, {
      size: 36,
      weight: 600,
      color: INK.white,
      fill: INK.blue,
    });
    text(ctx, "Two-minute demo", M + w + 28, y + 12, { size: 36, color: INK.ice });
  });

  const { cells, r, quoted } = hive(film.sourceCount, film.quotes.length);
  const n = cells.length;
  const turn = Math.max(2.2, scene.end - 3.6);
  for (const [i, c] of cells.entries()) {
    const s = pop(u, 0.5 + (i / n) * 1.3);
    if (s <= 0) continue;
    const [x, cy] = [HIVE.x + c.x * r, HIVE.y + c.y * r];
    hex(ctx, x, cy, r * 0.92 * s, {
      fill: i % 5 === 0 ? INK.sky : i % 3 === 0 ? "#2b7fff" : INK.blue,
    });
  }
  // Drawn last, so the quoted cells sit on top of their neighbors.
  for (const [i, k] of quoted.entries()) {
    const c = cells[k];
    const hot = ramp(u, turn + i * 0.25, 0.4);
    if (c && hot)
      hex(ctx, HIVE.x + c.x * r, HIVE.y + c.y * r, r * mix(0.92, 1.1, hot), { fill: INK.amber });
  }
  enter(ctx, u, 1.5, () =>
    text(ctx, `${plural(n, "public source")}${n === 1 ? "" : ", one cell each"}`, HIVE.x, 846, {
      size: 32,
      color: INK.ice,
      align: "center",
    }),
  );
  if (film.quotes.length)
    enter(ctx, u, turn, () => {
      const s = `${film.quotes.length} quoted next`;
      const w = measure(ctx, s, 32, 600);
      hex(ctx, HIVE.x - w / 2 - 14, 883, 14, { fill: INK.amber });
      text(ctx, s, HIVE.x + 14, 894, { size: 32, weight: 600, color: INK.white, align: "center" });
    });
};

const YELLOW = "#ffd98a";
const LEADING = 1.3;
/** The biggest size that fits the box. Text that is still too long is cut with an ellipsis. */
function fitBox(ctx: Ctx, s: string, sizes: number[], width: number, height: number) {
  const room = (size: number) => Math.max(1, Math.floor(height / (size * LEADING)));
  const size = sizes.find((n) => wrap(ctx, s, width, n).length <= room(n)) ?? sizes.at(-1) ?? 28;
  return fit(ctx, s, { sizes: [size], width, max: room(size) });
}
const KIND: Record<string, string> = {
  website: "Your website",
  grant: "Grant",
  trial: "Clinical trial",
};
function quoteCard(
  ctx: Ctx,
  q: Quote,
  o: { x: number; y: number; w: number; h: number; sizes: number[]; sweep: number; lead?: string },
) {
  box(ctx, o.x, o.y, o.w, o.h, { fill: INK.white, stroke: INK.border });
  const pad = 40;
  let y = o.y;
  if (o.lead) {
    const { size, lines } = fit(ctx, o.lead, {
      sizes: [40, 37, 34, 31, 28],
      width: o.w - pad * 2,
      max: 2,
      weight: 600,
    });
    paragraph(ctx, lines, o.x + pad, y + 36 + size, { size, weight: 600, leading: 1.25 });
    y += 26 + lines.length * size * 1.25;
  }
  const w = pill(
    ctx,
    isPaper(q) ? "Paper" : (KIND[q.sourceType] ?? "Public source"),
    o.x + pad,
    y + 54,
    {
      size: 25,
      weight: 600,
      color: INK.blue,
      fill: INK.pale,
    },
  );
  text(ctx, q.date ? formatDate(q.date) : "No date given", o.x + pad + w + 20, y + 63, {
    size: 25,
    color: INK.muted,
  });
  const { size, lines } = fitBox(ctx, q.text, o.sizes, o.w - pad * 2, o.y + o.h - y - 160);
  const step = size * LEADING;
  const first = y + 96 + size;
  const parts = lines.flatMap((l, i) => {
    const a = Math.max(q.from, l.at);
    const b = Math.min(q.to, l.at + l.text.length);
    return b > a ? [{ l, i, a: a - l.at, b: b - l.at }] : [];
  });
  for (const [k, p] of parts.entries()) {
    const x = o.x + pad + measure(ctx, p.l.text.slice(0, p.a), size);
    const width = measure(ctx, p.l.text.slice(p.a, p.b), size);
    const shown = (width + 6) * clamp(o.sweep * parts.length - k);
    box(ctx, x - 3, first + p.i * step - size * 0.86, shown, size * 1.16, { r: 8, fill: YELLOW });
  }
  paragraph(ctx, lines, o.x + pad, first, { size, leading: LEADING });
  const isTitle = q.source.includes(q.text.replace(/^… | …$/g, ""));
  const source = isTitle ? "From its title" : q.source;
  text(ctx, clip(ctx, source, o.w - pad * 2, 24), o.x + pad, o.y + o.h - 30, {
    size: 24,
    color: INK.muted,
  });
}
const BIG = [44, 40, 36, 33, 30];
const SMALL = [34, 32, 30, 28];
/** One quote fills the scene, two share it, and the best of three gets the wide card. */
const CARDS = [
  [],
  [{ x: M, y: 262, w: RIGHT - M, h: 500, sizes: [60, 54, 48, 42, 36] }],
  [222, 526].map((y) => ({ x: M, y, w: RIGHT - M, h: 280, sizes: BIG })),
  [
    { x: M, y: 222, w: RIGHT - M, h: 256, sizes: BIG },
    { x: M, y: 502, w: 850, h: 320, sizes: SMALL },
    { x: M + 878, y: 502, w: 850, h: 320, sizes: SMALL },
  ],
];
const evidence: Draw = (ctx, film, scene, t) => {
  heading(ctx, scene, t, `What public sources say about ${film.script.spoken}`);
  for (const [i, card] of (CARDS[film.quotes.length] ?? []).entries()) {
    const q = film.quotes[i];
    const sweep = clamp((t - cue(scene, "word for word") - i * 0.35) / 0.9);
    if (q) enter(ctx, t, scene.start + 0.5 + i * 0.35, () => quoteCard(ctx, q, { ...card, sweep }));
  }
  enter(ctx, t, lineAt(scene, 2), () => {
    box(ctx, M, 846, RIGHT - M, 68, { r: 34, stroke: INK.strong, width: 3, dash: [10, 9] });
    text(ctx, "Not public: how your team runs this today", M + 34, 890, { size: 29, weight: 600 });
    if (film.quotes.some((q) => q.sourceType === "publication"))
      text(ctx, "Papers can include partners' work", RIGHT - 34, 890, {
        size: 26,
        color: INK.muted,
        align: "right",
      });
  });
};

const today: Draw = (ctx, film, scene, t) => {
  heading(ctx, scene, t, "How it's usually done today", "Typical steps. Yours may differ");
  const { steps, first } = film.script;
  const [d0, d1] = [lineEnd(scene, 0) - lineAt(scene, 0), lineEnd(scene, 1) - lineAt(scene, 1)];
  const start = (i: number) =>
    i < first
      ? lineAt(scene, 0) + (d0 * i) / first
      : lineAt(scene, 1) + (d1 * (i - first)) / (steps.length - first);
  const place = (i: number) => ({ x: 240 + i * 288, y: i % 2 ? 480 : 394 });
  const done = lineEnd(scene, 1);

  for (let i = 1; i < steps.length; i++) {
    const [p, q] = [place(i - 1), place(i)];
    const e = ramp(t, scene.start + 0.35 + i * 0.09, 0.4);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(mix(p.x, q.x, e), mix(p.y, q.y, e));
    paint(ctx, { stroke: t > start(i) ? INK.amber : INK.strong, width: 7 });
  }
  for (const [i, step] of steps.entries()) {
    const { x, y } = place(i);
    const s = pop(t, scene.start + 0.3 + i * 0.09);
    if (s <= 0) continue;
    const next = i + 1 < steps.length ? start(i + 1) : done;
    const work = clamp((t - start(i)) / Math.max(0.1, next - start(i)));
    hex(ctx, x, y, 98 * s, { fill: INK.white, stroke: INK.strong, width: 5 });
    if (work > 0) {
      ctx.save();
      ctx.beginPath();
      hexPath(ctx, x, y, 98);
      ctx.clip();
      ctx.fillStyle = INK.amberPale;
      ctx.fillRect(x - 100, y + 98 - 196 * work, 200, 196 * work);
      ctx.restore();
      hex(ctx, x, y, 98, { stroke: INK.amber, width: 7 });
    }
    group(ctx, { alpha: clamp(s) }, () => {
      text(ctx, String(i + 1), x, y + 22, {
        size: 64,
        weight: 600,
        align: "center",
        color: work > 0 ? INK.amberInk : INK.slate,
      });
      const lines = wrap(ctx, step, 262, 31, 600);
      paragraph(ctx, lines, x, y + 146, { size: 31, weight: 600, align: "center", leading: 1.22 });
    });
  }
  // The scientist walks from step to step.
  const now = steps.findLastIndex((_, i) => t >= start(i));
  if (now >= 0) {
    const [p, q] = [place(Math.max(0, now - 1)), place(now)];
    const e = now ? ramp(t, start(now), 0.45) : 1;
    const bob = Math.sin((t - start(now)) * 7) * (t < done ? 5 : 0);
    group(ctx, { alpha: ramp(t, start(0), 0.3) }, () =>
      person(ctx, mix(p.x, q.x, e), mix(p.y, q.y, e) - 148 + bob, 40),
    );
  }
  const loop = ramp(t, done - 0.4, 0.9);
  if (loop > 0) {
    const [a, b] = [place(5), place(0)];
    ctx.beginPath();
    ctx.moveTo(a.x, 686);
    ctx.lineTo(a.x, 708);
    ctx.arcTo(a.x, 732, a.x - 24, 732, 24);
    ctx.lineTo(b.x + 24, 732);
    ctx.arcTo(b.x, 732, b.x, 708, 24);
    ctx.lineTo(b.x, 622);
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK.amber;
    const length = a.x - b.x + 130;
    ctx.setLineDash([length * loop, length * 2]);
    ctx.stroke();
    ctx.setLineDash([]);
    group(ctx, { alpha: ramp(t, done + 0.3, 0.4) }, () => {
      ctx.beginPath();
      ctx.moveTo(b.x - 15, 638);
      ctx.lineTo(b.x, 620);
      ctx.lineTo(b.x + 15, 638);
      paint(ctx, { stroke: INK.amber, width: 6 });
      pill(ctx, "Then again for the next one", W / 2, 732, {
        size: 28,
        weight: 600,
        align: "center",
        color: INK.amberInk,
        fill: INK.amberPale,
        stroke: INK.amber,
      });
    });
  }
  enter(ctx, t, scene.start + 0.9, () => {
    const { hoursPerRun, runsPerMonth } = film.value;
    const p = clamp((t - start(0)) / (done - start(0)));
    box(ctx, M, 784, RIGHT - M, 128, { fill: INK.white, stroke: INK.border });
    const [cx, cy] = [M + 82, 848];
    disc(ctx, cx, cy, 40, { fill: INK.amberPale, stroke: INK.amber, width: 6 });
    const a = p * hoursPerRun * TWO_PI - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28);
    ctx.lineCap = "round";
    paint(ctx, { stroke: INK.amberInk, width: 6 });
    ctx.lineCap = "butt";
    const spent = p < 1 ? Math.floor(p * hoursPerRun * 2) / 2 : hoursPerRun;
    const hours = plural(spent, "hour");
    text(ctx, hours, M + 156, 868, { size: 62, weight: 600, color: INK.amberInk });
    const w = Math.max(
      measure(ctx, plural(hoursPerRun, "hour"), 62, 600),
      measure(ctx, hours, 62, 600),
    );
    text(ctx, `hands-on, each run${film.own ? "" : " (example)"}`, M + 156 + w + 24, 864, {
      size: 34,
      color: INK.muted,
    });
    group(ctx, { alpha: ramp(t, lineAt(scene, 2), 0.4) }, () =>
      text(
        ctx,
        `${plural(runsPerMonth, "run")} a month${film.own ? "" : " (example)"}`,
        RIGHT - 44,
        864,
        {
          size: 34,
          weight: 600,
          color: INK.amberInk,
          align: "right",
        },
      ),
    );
  });
};

const axon: Draw = (ctx, film, scene, t) => {
  heading(ctx, scene, t, "The same work with Axon", "Illustration, not the Axon screen");
  const top = 226;
  const height = 680;
  const title = (s: string, x: number, color: string) =>
    text(ctx, s, x, top + 62, { size: 34, weight: 600, color });
  const last = scene.lines.length - 1;

  enter(ctx, t, scene.start + 0.35, () => {
    box(ctx, M, top, 500, height, { fill: INK.white, stroke: INK.border });
    person(ctx, M + 62, top + 50, 28);
    title("Your scientist asks", M + 106, INK.text);
    const { size, lines } = fitBox(ctx, film.script.ask, [40, 38, 36, 34, 32], 376, 420);
    const step = size * LEADING;
    const typed = Math.floor(
      film.script.ask.length *
        clamp((t - lineAt(scene, 0) - 0.2) / (lineAt(scene, 1) - lineAt(scene, 0) + 0.6)),
    );
    box(ctx, M + 34, top + 106, 432, lines.length * step + 60, { r: 26, fill: INK.pale });
    const y = (i: number) => top + 130 + size + i * step;
    for (const [i, l] of lines.entries())
      text(ctx, l.text.slice(0, Math.max(0, typed - l.at)), M + 62, y(i), { size });
    if (typed < film.script.ask.length && Math.floor(t * 2.5) % 2 === 0) {
      const i = Math.max(
        0,
        lines.findLastIndex((l) => typed >= l.at),
      );
      const l = lines[i];
      const x = M + 66 + (l ? measure(ctx, l.text.slice(0, typed - l.at), size) : 0);
      ctx.fillStyle = INK.blue;
      ctx.fillRect(x, y(i) - size * 0.86, 4, size * 1.1);
    }
    text(ctx, "In plain language", M + 42, top + height - 40, { size: 28, color: INK.muted });
  });
  flow(ctx, 612, top + 300, 660, t, ramp(t, lineAt(scene, 1) - 0.3, 0.3));

  const rows = film.script.rows;
  const begin = lineAt(scene, 1);
  const each = (lineAt(scene, last) - 0.4 - begin) / rows.length;
  const [pitch, tall] = film.confirm ? [88, 72] : [98, 80];
  const tags = rows.map(([, tool]) => (tool ? measure(ctx, tool, 25, 600) + 36 : 0));
  const room = (i: number) => 466 - (tags[i] ?? 0);
  const nameSize =
    [31, 30, 29, 28, 27, 26].find((z) =>
      rows.every(([name], i) => measure(ctx, name, z, 600) <= room(i)),
    ) ?? 25;
  enter(ctx, t, scene.start + 0.5, () => {
    box(ctx, 676, top, 660, height, { fill: INK.navy });
    hex(ctx, 736, top + 50, 24, { fill: INK.blue });
    title("Axon runs the steps", 778, INK.white);
    for (const [i, [name, tool]] of rows.entries()) {
      const y = top + 152 + i * pitch;
      const from = begin + i * each;
      const p = clamp((t - from) / each);
      box(ctx, 708, y - tall / 2, 596, tall, { r: 20, fill: p > 0 ? "#1b3158" : "#142647" });
      const cx = 754;
      if (p >= 1) {
        hex(ctx, cx, y, 25 * pop(t, from + each), { fill: "#5fd39b" });
        tick(ctx, cx, y, 24, INK.navy, ramp(t, from + each + 0.1, 0.3));
      } else {
        hex(ctx, cx, y, 25, { stroke: p > 0 ? INK.sky : INK.line, width: 4 });
        if (p > 0) {
          ctx.beginPath();
          ctx.arc(cx, y, 11, t * 6, t * 6 + 4.2);
          paint(ctx, { stroke: INK.sky, width: 4 });
        }
      }
      text(ctx, clip(ctx, name, room(i), nameSize, 600), 796, y + 11, {
        size: nameSize,
        weight: 600,
        color: p > 0 ? INK.white : INK.slate,
      });
      if (tool)
        pill(ctx, tool, 1286, y, {
          size: 25,
          weight: 600,
          align: "right",
          pad: 18,
          color: p > 0 ? INK.navy : INK.slate,
          fill: p > 0 ? INK.ice : "#1f3459",
        });
    }
    const kept = rows.filter((_, i) => t >= begin + (i + 1) * each).length;
    text(ctx, `${kept} of ${rows.length} steps recorded`, 716, top + height - 36, {
      size: 28,
      color: INK.ice,
    });
  });
  flow(ctx, 1352, top + 300, 1400, t, ramp(t, lineAt(scene, last) - 0.3, 0.3));

  enter(ctx, t, scene.start + 0.65, () => {
    box(ctx, 1416, top, RIGHT - 1416, height, { fill: INK.white, stroke: INK.border });
    person(ctx, 1474, top + 50, 28);
    title("Your scientist", 1518, INK.text);
    text(ctx, "checks", 1518, top + 100, { size: 34, weight: 600 });
    const jobs = [
      ["Check the result", "checks the result"],
      ["Stop a run", "stop"],
      ["Change a step", "change"],
      ["Rerun it", "rerun"],
    ] as const;
    for (const [i, [name, word]] of jobs.entries()) {
      const y = top + 186 + i * 92;
      const e = pop(t, cue(scene, word));
      box(ctx, 1448, y - 36, RIGHT - 1480, 72, {
        r: 20,
        fill: e > 0 ? INK.pale : INK.canvas,
        ...(e > 0 ? { stroke: INK.blue, width: 3 } : {}),
      });
      hex(ctx, 1490, y, 18, { fill: e > 0 ? INK.blue : INK.border });
      tick(ctx, 1490, y, 17, INK.white, clamp(e));
      text(ctx, name, 1524, y + 11, {
        size: 31,
        weight: 600,
        color: e > 0 ? INK.text : INK.slate,
      });
    }
    paragraph(
      ctx,
      wrap(ctx, "Nothing is final until a person says so", 330, 28),
      1452,
      top + height - 74,
      {
        size: 28,
        color: INK.muted,
      },
    );
  });
  if (film.confirm && last > 2)
    enter(ctx, t, lineAt(scene, 2), () =>
      pill(ctx, "Confirm this workflow with Mirror Physics first", 1006, top + 582, {
        size: 24,
        weight: 600,
        align: "center",
        color: INK.amberInk,
        fill: INK.amberPale,
      }),
    );
};

/** A demo Mirror Physics shares, next to the sentence of theirs that it was picked for. */
const demo: Draw = (ctx, film, scene, t) => {
  if (!film.demo) return;
  const { demo: d, why, quote } = film.demo;
  const { name } = SUBJECTS[d.subject];
  heading(
    ctx,
    scene,
    t,
    `A real Axon demo${why ? ` on ${name}` : ""}`,
    "Mirror Physics' own, public",
    true,
  );
  const [top, tall] = [226, 600];
  const picture = pictureOf(d.image);
  const wide = picture ? (tall * picture.width) / picture.height : 0;
  if (picture)
    enter(ctx, t, scene.start + 0.3, () => {
      const zoom = mix(1.06, 1, ramp(t, scene.start + 0.3, 5));
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(M, top, wide, tall, 28);
      ctx.clip();
      ctx.imageSmoothingQuality = "high";
      const [w, h] = [wide * zoom, tall * zoom];
      ctx.drawImage(picture, M - (w - wide) / 2, top - (h - tall) / 2, w, h);
      ctx.restore();
      box(ctx, M, top, wide, tall, { stroke: INK.border });
    });
  enter(ctx, t, scene.start + 0.5, () => {
    const page = d.page.replace(/^https:\/\/www\.|\/$/g, "");
    text(ctx, page, M, top + tall + 42, { size: 30, weight: 600 });
    text(ctx, "Open it there to see every step", M, top + tall + 80, {
      size: 26,
      color: INK.muted,
    });
  });

  const x = M + (picture ? wide + 28 : 0);
  const w = RIGHT - x;
  const bottom = top + tall + (picture ? 84 : 0);
  const title = fit(ctx, d.title, { sizes: [42, 38, 34], width: w - 80, max: 2, weight: 600 });
  const under = 40 + title.lines.length * title.size * 1.2;
  const h = under + (d.tools.length ? 100 : 36);
  const card = { x, y: top, w, h: bottom - top - h - 28 };
  enter(ctx, t, scene.start + 0.5, () => {
    if (quote && why) {
      quoteCard(ctx, quote, {
        ...card,
        sizes: BIG,
        sweep: clamp((t - cue(scene, name)) / 0.9),
        lead: why.replace(/(\S+) of those/, "$1\u00a0of\u00a0those"),
      });
      return;
    }
    box(ctx, x, top, w, card.h, { fill: INK.white, stroke: INK.border });
    pill(ctx, "General example", x + 40, top + 54, {
      size: 25,
      weight: 600,
      color: INK.blue,
      fill: INK.pale,
    });
    const { size, lines } = fitBox(ctx, d.shows, [52, 48, 44, 40, 36], w - 80, card.h - 170);
    paragraph(ctx, lines, x + 40, top + 100 + size, { size, leading: LEADING });
    text(ctx, "It isn't about your own targets", x + 40, top + card.h - 30, {
      size: 24,
      color: INK.muted,
    });
  });
  const begin = lineAt(scene, 1);
  enter(ctx, t, begin - 0.2, () => {
    const y = bottom - h;
    box(ctx, x, y, w, h, { fill: INK.navy });
    paragraph(ctx, title.lines, x + 40, y + 30 + title.size, {
      size: title.size,
      weight: 600,
      color: INK.white,
      leading: 1.2,
    });
    if (!d.tools.length) return;
    const label = "Tools it ran";
    const row = (size: number) =>
      d.tools.reduce((n, s) => n + measure(ctx, s, size, 600) + 48, measure(ctx, label, size) + 20);
    const size = [28, 26, 24].find((n) => row(n) <= w - 80) ?? 22;
    const middle = y + under + 48;
    text(ctx, label, x + 40, middle + size * 0.35, { size, color: INK.ice });
    let left = x + 60 + measure(ctx, label, size);
    for (const [i, tool] of d.tools.entries())
      group(ctx, { alpha: ramp(t, begin + 0.8 + i * 0.4, 0.3) }, () => {
        left +=
          pill(ctx, tool, left, middle, {
            size,
            weight: 600,
            pad: 18,
            color: INK.navy,
            fill: INK.ice,
          }) + 12;
      });
  });
};

type Visual = (
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
  from: number,
) => void;
/** Rows of equal cells that fill in from the left. `n` cells, `cols` a row. */
function cells(
  ctx: Ctx,
  o: { x: number; y: number; w: number; n: number; cols: number; done: number; on?: string },
) {
  const r = o.w / (o.cols + 0.5) / Math.sqrt(3);
  for (const on of [false, true]) {
    ctx.beginPath();
    for (let i = 0; i < o.n; i++) {
      if (i < o.done !== on) continue;
      const row = Math.floor(i / o.cols);
      const x = o.x + ((i % o.cols) + 0.5 + (row % 2) / 2) * r * Math.sqrt(3);
      hexPath(ctx, x, o.y + r + row * r * 1.5, r * 0.86);
    }
    paint(ctx, { fill: on ? (o.on ?? INK.blue) : INK.ice });
  }
}
const VISUALS: Record<string, { big: string; unit: string; draw: Visual; key?: string }> = {
  parallel_md: {
    big: "120 at once",
    unit: "simulation setups, run in parallel",
    key: "One cell is one setup",
    draw: (ctx, x, y, w, _h, t, from) => {
      // Every cell fills at the same moment, because the runs happened side by side.
      const p = clamp((t - from) / 2.6);
      const r = w / 24.5 / Math.sqrt(3);
      for (let i = 0; i < 120; i++) {
        const row = Math.floor(i / 24);
        const cx = x + ((i % 24) + 0.5 + (row % 2) / 2) * r * Math.sqrt(3);
        const cy = y + 26 + r + row * r * 1.5;
        hex(ctx, cx, cy, r * 0.88, { fill: INK.ice });
        if (p > 0) hex(ctx, cx, cy, r * 0.88 * Math.sqrt(p), { fill: INK.blue });
      }
    },
  },
  screening: {
    big: "About 155,000",
    unit: "docking calculations, start to finish, in hours",
    key: "One cell is 100 calculations",
    draw: (ctx, x, y, w, _h, t, from) =>
      cells(ctx, { x, y, w, n: 1550, cols: 92, done: Math.round(1550 * clamp((t - from) / 4)) }),
  },
  property_models: {
    big: "Under an hour",
    unit: "to build usable property models",
    draw: (ctx, x, y, w, h, t, from) => {
      const [cx, cy, r] = [x + w / 2, y + h / 2, h / 2 - 8];
      disc(ctx, cx, cy, r, { fill: INK.canvas, stroke: INK.border, width: 4 });
      const end = -Math.PI / 2 + TWO_PI * 0.93 * ramp(t, from, 2.4);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r - 16, -Math.PI / 2, end);
      ctx.closePath();
      paint(ctx, { fill: INK.ice });
      for (let i = 0; i < 12; i++) {
        const a = (TWO_PI * i) / 12;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
        ctx.lineTo(cx + Math.cos(a) * (r - 22), cy + Math.sin(a) * (r - 22));
        paint(ctx, { stroke: INK.strong, width: 5 });
      }
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(end) * (r - 26), cy + Math.sin(end) * (r - 26));
      ctx.lineCap = "round";
      paint(ctx, { stroke: INK.blue, width: 10 });
      ctx.lineCap = "butt";
      disc(ctx, cx, cy, 13, { fill: INK.blue });
    },
  },
  design_run: {
    big: "5,000 molecules",
    unit: "designed in under an hour",
    key: "One cell is 10 molecules",
    draw: (ctx, x, y, w, _h, t, from) =>
      cells(ctx, { x, y, w, n: 500, cols: 50, done: Math.round(500 * clamp((t - from) / 3.5)) }),
  },
  conformer_search: {
    big: "Set up, ran, analyzed",
    unit: "a conformer search for atorvastatin, a real drug",
    draw: (ctx, x, y, w, h, t, from) => {
      for (const [i, s] of ["Set up", "Ran", "Analyzed"].entries()) {
        const cx = x + (w * (i + 0.5)) / 3;
        const cy = y + h / 2 - 26;
        const e = pop(t, from + i * 0.7);
        if (i) flow(ctx, cx - w / 3 + 98, cy, cx - 98, t, ramp(t, from + i * 0.7 - 0.4, 0.4));
        hex(ctx, cx, cy, 82, { fill: INK.canvas, stroke: INK.ice, width: 5 });
        hex(ctx, cx, cy, 82 * e, { fill: INK.blue });
        tick(ctx, cx, cy, 70, INK.white, ramp(t, from + i * 0.7 + 0.2, 0.35));
        text(ctx, s, cx, cy + 128, { size: 30, weight: 600, align: "center" });
      }
    },
  },
  tool_calls: {
    big: "About 12",
    unit: "tool calls for each instruction from a person",
    draw: (ctx, x, y, w, h, t, from) => {
      const [px, py] = [x + 90, y + h / 2];
      for (let i = 0; i < 12; i++) {
        const cx = x + w - 420 + (i % 6) * 72;
        const cy = py + (i < 6 ? -62 : 62);
        const e = ramp(t, from + i * 0.14, 0.45);
        ctx.beginPath();
        ctx.moveTo(px + 60, py);
        ctx.bezierCurveTo(px + 220, py, cx - 160, cy, mix(px + 60, cx, e), mix(py, cy, e));
        if (e > 0) paint(ctx, { stroke: INK.ice, width: 3 });
      }
      for (let i = 0; i < 12; i++) {
        const cx = x + w - 420 + (i % 6) * 72;
        const cy = py + (i < 6 ? -62 : 62);
        hex(ctx, cx, cy, 36 * pop(t, from + 0.25 + i * 0.14), { fill: INK.blue });
      }
      person(ctx, px, py, 60);
      text(ctx, "1 instruction", px, py + 104, { size: 28, weight: 600, align: "center" });
    },
  },
  agent_benchmark: {
    big: "26 of 27",
    unit: "short tasks finished. A general AI agent finished 18",
    key: "One cell is one task",
    draw: (ctx, x, y, w, _h, t, from) => {
      for (const [i, [name, n]] of (
        [
          ["Axon", 26],
          ["General AI agent", 18],
        ] as const
      ).entries()) {
        const top = y + i * 116;
        text(ctx, name, x, top + 26, { size: 28, weight: 600 });
        text(ctx, String(n), x + w, top + 26, { size: 28, weight: 600, align: "right" });
        const done = Math.round(n * clamp((t - from - i * 0.3) / 1.8));
        cells(ctx, { x, y: top + 40, w, n: 27, cols: 27, done, on: i ? INK.slate : INK.blue });
      }
    },
  },
};
const proof: Draw = (ctx, film, scene, t) => {
  heading(ctx, scene, t, "What Mirror Physics has published", "Their own tests of Axon", true);
  const [top, height] = [226, 684];
  const v = VISUALS[film.script.proof];
  const p = PUBLISHED[film.script.proof];
  if (v)
    enter(ctx, t, scene.start + 0.35, () => {
      const [x, w] = [M, 1040];
      box(ctx, x, top, w, height, { fill: INK.white, stroke: INK.border });
      text(ctx, v.big, x + 48, top + 108, { size: 88, weight: 600, color: INK.blue });
      text(ctx, v.unit, x + 50, top + 164, { size: 34 });
      v.draw(ctx, x + 50, top + 200, w - 100, 256, t, lineAt(scene, 0) + 1.6);
      if (v.key) text(ctx, v.key, x + 50, top + 486, { size: 26, color: INK.muted });
      const q = fit(ctx, `“${p.quote}”`, { sizes: [29, 27, 25], width: w - 100, max: 2 });
      paragraph(ctx, q.lines, x + 50, top + 536, { size: q.size });
      const notes = `Mirror Physics, ${formatDate(p.date)}. ${p.caveat}.`;
      paragraph(ctx, wrap(ctx, notes, w - 100, 25), x + 50, top + 616, {
        size: 25,
        color: INK.muted,
      });
    });
  enter(ctx, t, lineAt(scene, 1) - 0.2, () => {
    const [x, w] = [1164, RIGHT - 1164];
    box(ctx, x, top, w, height, { fill: INK.white, stroke: INK.border });
    text(ctx, "Against a general AI agent", x + 44, top + 66, { size: 34, weight: 600 });
    text(ctx, "Average per finished task", x + 44, top + 106, { size: 27, color: INK.muted });
    const bars = [
      { name: "Time", result: "3 times faster", share: 1 / 3, word: "three times faster" },
      { name: "Cost", result: "30% cheaper", share: 0.7, word: "thirty percent" },
    ];
    const full = w - 88;
    for (const [i, b] of bars.entries()) {
      const y = top + 172 + i * 206;
      const at = cue(scene, b.word);
      text(ctx, b.name, x + 44, y, { size: 30, weight: 600 });
      group(ctx, { alpha: ramp(t, at, 0.4) }, () =>
        text(ctx, b.result, x + w - 44, y, {
          size: 38,
          weight: 600,
          color: INK.blue,
          align: "right",
        }),
      );
      const grow = ramp(t, at - 0.5, 0.8);
      box(ctx, x + 44, y + 22, full * grow, 50, { r: 12, fill: INK.border });
      box(ctx, x + 44, y + 82, full * b.share * grow, 50, { r: 12, fill: INK.blue });
      group(ctx, { alpha: grow }, () => {
        text(ctx, "General AI agent", x + 62, y + 57, { size: 26, color: INK.muted });
        text(ctx, "Axon", x + 62, y + 117, { size: 26, weight: 600, color: INK.white });
      });
    }
    const b = PUBLISHED.agent_benchmark;
    paragraph(
      ctx,
      wrap(ctx, `Mirror Physics, ${formatDate(b.date)}. ${b.caveat}.`, full, 25),
      x + 44,
      top + 576,
      { size: 25, color: INK.muted },
    );
  });
};

/** One cell for each hands-on hour. Big teams would need hundreds of cells, so there one cell is several hours. */
export function hourGrid(film: Film) {
  const { runsPerMonth: runs, hoursPerRun: hours, shareLow, shareHigh } = film.value;
  const whole = Number.isInteger(runs) && Number.isInteger(hours);
  if (whole && runs * hours <= 132 && Math.max(runs, hours) <= 24 && Math.min(runs, hours) <= 12) {
    // Hours run along each row, unless there are more runs than hours. Then each run is a column.
    const across = runs > hours;
    return {
      each: 1,
      byRun: true,
      across,
      cols: across ? runs : hours,
      cells: Array.from({ length: runs * hours }, (_, i) => {
        const run = Math.floor(i / hours);
        const left = hours - (i % hours);
        const share = (percent: number) => clamp((hours * percent) / 100 - left + 1);
        return {
          col: across ? run : i % hours,
          row: across ? i % hours : run,
          size: 1,
          low: share(shareLow),
          high: share(shareHigh),
        };
      }),
    };
  }
  const total = runs * hours;
  const each = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 100_000].find(
    (n) => total / n <= 120,
  ) as number;
  const n = Math.max(1, Math.ceil(total / each));
  const cols = Math.ceil(Math.sqrt(n * 1.5));
  return {
    each,
    byRun: false,
    across: false,
    cols,
    cells: Array.from({ length: n }, (_, i) => {
      const share = (percent: number) => clamp((total * percent) / 100 / each - i);
      return {
        col: i % cols,
        row: Math.floor(i / cols),
        size: clamp(total / each - i),
        low: share(shareLow),
        high: share(shareHigh),
      };
    }),
  };
}
const OWN_LABEL = (film: Film) => (film.own ? "Your team's numbers" : "Example numbers");
const time: Draw = (ctx, film, scene, t) => {
  heading(ctx, scene, t, "What it could give back each month", OWN_LABEL(film), film.own);
  const { value: v, estimate: e } = film;
  const g = hourGrid(film);
  const rows = Math.max(...g.cells.map((c) => c.row)) + 1;
  const root3 = Math.sqrt(3);
  const area = { x: M, y: 226, w: 940, h: 684 };
  const label = g.byRun && !g.across ? 118 : 0;
  const r = Math.min(
    62,
    (area.w - 88 - label) / (root3 * (g.cols + 0.5)),
    (area.h - 210) / (1.5 * rows + 0.5),
  );
  const wide = root3 * r * (g.cols + (rows > 1 ? 0.5 : 0));
  const tall = r * (1.5 * rows + 0.5);
  const x0 = area.x + (area.w - wide - label) / 2 + label;
  const y0 = area.y + 34 + (area.h - 170 - tall) / 2 + (g.across ? 18 : 0);
  // With their own numbers the second sentence explains the cells. In the example they fill while the sum is read.
  // Until then pale cells wait, so the card is never empty.
  const wait = scene.start + 0.5;
  const fill = film.own ? scene.start + 0.7 : cue(scene, "hands-on hours") - 1;
  const back = film.own ? cue(scene, "the green cells") : lineAt(scene, 2) + 0.9;
  enter(ctx, t, scene.start + 0.3, () => {
    box(ctx, area.x, area.y, area.w, area.h, { fill: INK.white, stroke: INK.border });
    for (const [i, c] of g.cells.entries()) {
      const x = x0 + root3 * r * (c.col + 0.5 + (c.row % 2) / 2);
      const y = y0 + r * (1 + 1.5 * c.row);
      hex(ctx, x, y, r * 0.9 * pop(t, wait + (i / g.cells.length) * 0.7), { fill: INK.amberPale });
      const s = pop(t, fill + (i / g.cells.length) * 1.6);
      if (s <= 0) continue;
      const size = r * 0.9 * s;
      hex(ctx, x, y, size, { fill: "#ffc777" });
      if (c.size < 1) part(ctx, x, y, size, c.size, 1, INK.canvas, true);
      const p = ramp(t, back + (i / g.cells.length) * 0.7, 0.6);
      if (c.high > 0) part(ctx, x, y, size, 1 - c.high * p, 1, INK.greenMid, !g.across);
      if (c.low > 0) part(ctx, x, y, size, 1 - c.low * p, 1, INK.green, !g.across);
    }
    if (g.byRun && !g.across)
      for (let i = 0; i < rows; i++)
        group(ctx, { alpha: ramp(t, wait + (i / rows) * 0.7, 0.4) }, () =>
          text(ctx, `Run ${i + 1}`, x0 - 22, y0 + r * (1 + 1.5 * i) + 10, {
            size: 28,
            color: INK.muted,
            align: "right",
          }),
        );
    if (g.byRun && g.across)
      group(ctx, { alpha: ramp(t, wait + 0.4, 0.4) }, () =>
        text(ctx, "Each column is one run", x0 + wide / 2, y0 - 22, {
          size: 28,
          color: INK.muted,
          align: "center",
        }),
      );
    const y = area.y + area.h - 84;
    let x = area.x + 44;
    text(
      ctx,
      g.each === 1 ? "One cell is one hour" : `One cell is ${formatInt(g.each)} hours`,
      x,
      y,
      {
        size: 28,
        weight: 600,
      },
    );
    for (const [color, name] of [
      ["#ffc777", "still hands-on"],
      [INK.green, "given back"],
      ...(e.hoursLow < e.hoursHigh ? [[INK.greenMid, "given back at best"] as const] : []),
    ] as const) {
      hex(ctx, x + 14, y + 40, 14, { fill: color });
      text(ctx, name, x + 38, y + 50, { size: 27, color: INK.muted });
      x += measure(ctx, name, 27) + 76;
    }
  });
  const x = 1100;
  const sum = film.own ? scene.start + 1 : lineAt(scene, 1);
  enter(ctx, t, sum, () => {
    text(ctx, "Hands-on time today", x, 300, { size: 32, color: INK.muted });
    const n = e.hoursToday * ramp(t, sum, 1.4);
    text(ctx, `${number(n < e.hoursToday ? Math.round(n) : n)} hours a month`, x, 372, {
      size: 66,
      weight: 600,
      color: INK.amberInk,
    });
    text(ctx, `${plural(v.runsPerMonth, "run")} × ${plural(v.hoursPerRun, "hour")}`, x, 424, {
      size: 32,
      color: INK.muted,
    });
  });
  enter(ctx, t, back, () => {
    box(ctx, x - 40, 474, RIGHT - x + 40, 436, { fill: INK.greenPale });
    text(ctx, "Axon could give back", x, 544, { size: 32, weight: 600, color: INK.greenInk });
    const big = fit(ctx, `${span(e.hoursLow, e.hoursHigh)} hours`, {
      sizes: [92, 84, 76, 66, 56],
      width: RIGHT - x - 40,
      max: 1,
      weight: 600,
    });
    paragraph(ctx, big.lines, x, 640, { size: big.size, weight: 600, color: INK.greenInk });
    text(ctx, "every month", x, 694, { size: 34, weight: 600, color: INK.greenInk });
    text(ctx, `if it removes ${span(v.shareLow, v.shareHigh)}% of the hands-on work`, x, 744, {
      size: 30,
      color: INK.greenInk,
    });
    group(ctx, { alpha: ramp(t, back + 1.2, 0.5) }, () => {
      const [low, high] = [(e.hoursLow * 12) / 40, (e.hoursHigh * 12) / 40].map(Math.round) as [
        number,
        number,
      ];
      if (high >= 1)
        text(
          ctx,
          low >= 1 && low < high
            ? `About ${span(low, high)} working weeks a year`
            : `About ${plural(high, "working week")} a year${low < high ? " at best" : ""}`,
          x,
          846,
          { size: 36, weight: 600, color: INK.greenInk },
        );
    });
  });
};
/** Fills a slice of a hexagon, from `a` to `b` of its width (or its height). */
function part(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  a: number,
  b: number,
  fill: string,
  sideways: boolean,
) {
  if (b <= a) return;
  ctx.save();
  ctx.beginPath();
  const w = (r * Math.sqrt(3)) / 2;
  if (sideways) ctx.rect(x - w + 2 * w * a, y - r, 2 * w * (b - a), 2 * r);
  else ctx.rect(x - w, y - r + 2 * r * a, 2 * w, 2 * r * (b - a));
  ctx.clip();
  hex(ctx, x, y, r, { fill });
  ctx.restore();
}

const money: Draw = (ctx, film, scene, t) => {
  const { value: v, estimate: e } = film;
  // Hours stand in when the team has not put a price on them.
  const priced = e.dollarsHigh > 0;
  const title = priced ? "What that time is worth in a year" : "What that adds up to in a year";
  heading(ctx, scene, t, title, OWN_LABEL(film), film.own);
  const [low, high] = priced
    ? [e.dollarsLow * 12, e.dollarsHigh * 12]
    : [e.hoursLow * 12, e.hoursHigh * 12];
  const say = (n: number) =>
    `${span(Math.round(low * n), Math.round(high * n), priced ? "$" : "")}${priced ? "" : " hours"}`;
  enter(ctx, t, scene.start + 0.35, () => {
    box(ctx, M, 226, RIGHT - M, 218, { fill: INK.greenPale });
    const big = fit(ctx, say(1), {
      sizes: [108, 96, 84, 72, 60],
      width: 1130,
      max: 1,
      weight: 600,
    });
    paragraph(ctx, big.lines, M + 48, 350, { size: big.size, weight: 600, color: INK.greenInk });
    const at = priced ? `, at $${number(v.hourlyRate)} an hour` : "";
    text(ctx, `a year, for ${film.script.spoken}${at}`, M + 50, 406, {
      size: 32,
      color: INK.greenInk,
    });
    pill(ctx, priced ? "Before the cost of Axon" : "No hourly cost entered", RIGHT - 44, 336, {
      size: 30,
      weight: 600,
      align: "right",
      color: INK.amberInk,
      fill: INK.amberPale,
      stroke: INK.amber,
    });
  });
  const more = lineAt(scene, 1);
  const rows = [1, 2.5, 5].map((n) => (n === 1 ? v.runsPerMonth : Math.round(v.runsPerMonth * n)));
  const most = Math.max(...rows);
  for (const [i, runs] of rows.entries()) {
    const y = 520 + i * 94;
    const from = i ? more + (i - 1) * 0.45 : scene.start + 0.9;
    enter(ctx, t, from, () => {
      text(ctx, `${plural(runs, "run")} a month`, M, y + 12, { size: 32, weight: 600 });
      const x = 450;
      const wide = 860;
      const bar = wide * (runs / most) * ramp(t, from + 0.15, 0.9);
      box(ctx, x, y - 28, wide, 56, { r: 14, fill: INK.white, stroke: INK.border });
      box(ctx, x, y - 28, bar, 56, { r: 14, fill: INK.greenMid });
      box(ctx, x, y - 28, bar * (low / high), 56, { r: 14, fill: INK.green });
      text(ctx, say(runs / v.runsPerMonth), x + wide + 32, y + 12, {
        size: 32,
        weight: 600,
        color: INK.greenInk,
      });
    });
  }
  enter(ctx, t, lineAt(scene, 2), () => {
    box(ctx, M, 794, RIGHT - M, 118, { fill: INK.white, stroke: INK.border });
    hex(ctx, M + 66, 853, 32, { fill: INK.blue });
    tick(ctx, M + 66, 853, 30, INK.white, ramp(t, lineAt(scene, 2) + 0.3, 0.4));
    text(ctx, "“Only pay for the compute that’s used”", M + 124, 848, { size: 36, weight: 600 });
    const p = PUBLISHED.pay_for_use;
    text(ctx, `Mirror Physics, ${formatDate(p.date)}. ${p.caveat}`, M + 124, 889, {
      size: 26,
      color: INK.muted,
    });
  });
};

const pilot: Draw = (ctx, film, scene, t) => {
  heading(ctx, scene, t, "How to find your real number");
  const stages = [
    { name: "Explore", tag: "Free", when: "1 to 2 weeks", what: "Public data, in Axon's cloud" },
    {
      name: "Evaluate",
      tag: "Paid pilot",
      when: "1 to 3 months",
      what: "Your data, in a private cloud",
    },
    {
      name: "Decide",
      tag: "Your call",
      when: "With measured hours",
      what: "Same work, with and without Axon",
    },
  ];
  const times = [lineAt(scene, 1), lineAt(scene, 1) + 1.6, cue(scene, "compare") - 0.8];
  for (const [i, s] of stages.entries()) {
    const [x, w] = [M + i * 588, 552];
    const on = ramp(t, times[i] ?? 0, 0.4);
    enter(ctx, t, scene.start + 0.3 + i * 0.14, () => {
      box(ctx, x, 226, w, 246, { fill: INK.white, stroke: INK.border });
      if (on)
        group(ctx, { alpha: on }, () =>
          box(ctx, x, 226, w, 246, { fill: "#f3f8ff", stroke: INK.blue, width: 4 }),
        );
      hex(ctx, x + 62, 290, 34, { fill: on > 0.5 ? INK.blue : INK.border });
      text(ctx, String(i + 1), x + 62, 302, {
        size: 34,
        weight: 600,
        align: "center",
        color: on > 0.5 ? INK.white : INK.muted,
      });
      text(ctx, s.name, x + 114, 304, { size: 44, weight: 600 });
      pill(ctx, s.tag, x + w - 32, 290, {
        size: 26,
        weight: 600,
        align: "right",
        color: i ? INK.muted : INK.greenInk,
        fill: i ? INK.canvas : INK.greenPale,
      });
      text(ctx, s.when, x + 36, 386, { size: 34, weight: 600 });
      text(ctx, clip(ctx, s.what, w - 60, 29), x + 36, 432, { size: 29, color: INK.muted });
    });
  }
  enter(ctx, t, lineAt(scene, 1) + 0.5, () => {
    const w = 980;
    box(ctx, M, 500, w, 412, { fill: INK.white, stroke: INK.border });
    text(ctx, "A first task to try, on public data", M + 40, 556, { size: 28, color: INK.muted });
    const task = fit(ctx, film.pilot.task, {
      sizes: [40, 36, 33, 31],
      width: w - 80,
      max: 2,
      weight: 600,
    });
    const y = paragraph(ctx, task.lines, M + 40, 612, {
      size: task.size,
      weight: 600,
      leading: 1.25,
    });
    const under = Math.max(y + 10, 726);
    text(ctx, "It worked if", M + 40, under, { size: 28, color: INK.muted });
    let row = under + 48;
    const checks = film.pilot.success.slice(0, 2);
    const wrapped = (size: number) => checks.map((s) => wrap(ctx, s, w - 136, size));
    const tallness = (size: number) =>
      wrapped(size).flat().length * size * 1.32 + (checks.length - 1) * 12;
    const size = [29, 27, 25].find((z) => row - z + tallness(z) <= 890) ?? 23;
    for (const [i, lines] of wrapped(size).entries()) {
      hex(ctx, M + 58, row - 10, 16, { fill: INK.green });
      tick(ctx, M + 58, row - 10, 15, INK.white, ramp(t, lineAt(scene, 2) + i * 0.4, 0.3));
      row = paragraph(ctx, lines, M + 90, row, { size }) + 12;
    }
  });
  enter(ctx, t, lineAt(scene, 1) + 0.8, () => {
    const [x, w] = [1104, RIGHT - 1104];
    const ask = lineAt(scene, 3);
    const on = ramp(t, ask, 0.4);
    box(ctx, x, 500, w, 412, { fill: INK.navy });
    text(ctx, film.own ? "Two numbers to keep current" : "Two numbers to bring", x + 40, 562, {
      size: 34,
      weight: 600,
      color: INK.white,
    });
    for (const [i, [name, word, n]] of (
      [
        ["Runs a month", "runs a month", film.value.runsPerMonth],
        ["Hands-on hours per run", "hands-on", film.value.hoursPerRun],
      ] as const
    ).entries()) {
      const y = 596 + i * 146;
      const lit = ramp(t, cue(scene, word), 0.3);
      const beat = lit * (0.5 + 0.5 * Math.sin((t - ask) * 5));
      box(ctx, x + 40, y, w - 80, 122, {
        r: 22,
        fill: "#1b3158",
        stroke: lit ? INK.sky : INK.line,
        width: 3 + 3 * beat,
      });
      text(ctx, name, x + 72, y + 74, { size: 34, weight: 600, color: INK.white });
      const [bx, bw] = [x + w - 220, 148];
      box(ctx, bx, y + 22, bw, 78, { r: 16, fill: INK.white });
      const shown = film.own ? number(n) : "?";
      const size = fit(ctx, shown, {
        sizes: [46, 38, 30, 24],
        width: bw - 20,
        max: 1,
        weight: 600,
      });
      text(ctx, shown, bx + bw / 2, y + 62 + size.size * 0.35, {
        size: size.size,
        weight: 600,
        align: "center",
        color: film.own || on > 0.5 ? INK.blue : INK.slate,
      });
    }
  });
};

const end: Draw = (ctx, film, scene, t) => {
  const u = t - scene.start;
  enter(ctx, u, 0.15, () => {
    text(ctx, "An independent demo", M, 330, { size: 92, weight: 600, color: INK.white });
    text(ctx, "Not made or approved by Mirror Physics", M, 400, { size: 46, color: INK.ice });
  });
  const credits = [
    "Quotes: word for word from public sources",
    film.demo
      ? "Axon demo and results: Mirror Physics' own, published"
      : "Axon results: Mirror Physics' own published tests",
    film.own
      ? "Hours and dollars: entered by your team"
      : "Hours and dollars: example numbers, not results",
    "Voice: computer generated (Kokoro)",
    "Music: Sascha Ende, ende.app (CC BY 4.0), trimmed",
  ];
  const size = Math.min(
    ...credits.map((s) => fit(ctx, s, { sizes: [34, 31, 28], width: 1040, max: 1 }).size),
  );
  const { cells, r, quoted } = hive(film.sourceCount, film.quotes.length);
  for (const [i, c] of cells.entries())
    hex(
      ctx,
      1524 + c.x * r * 0.86,
      480 + c.y * r * 0.86,
      r * 0.78 * pop(u, (i / cells.length) * 0.8),
      {
        fill: quoted.includes(i) ? INK.amber : "#1f3a6b",
      },
    );
  for (const [i, s] of credits.entries())
    enter(ctx, u, 0.45 + i * 0.12, () => {
      const y = 540 + i * 62;
      hex(ctx, M + 14, y - 11, 13, { fill: i === 2 ? INK.amber : INK.blue });
      text(ctx, clip(ctx, s, 1040, size), M + 48, y, { size, color: INK.ice });
    });
};

const DRAW: Record<SceneKey, Draw> = {
  open,
  evidence,
  today,
  axon,
  demo,
  proof,
  time,
  money,
  pilot,
  end,
};
const dark = (k: SceneKey) => k === "open" || k === "end";
const WIPE = 0.7;

function chrome(ctx: Ctx, film: Film, scene: Scene, t: number) {
  const name = clip(ctx, film.company, 900, 28, 600);
  text(ctx, name, M, 78, { size: 28, weight: 600 });
  text(ctx, FULL_TITLE(film), M + measure(ctx, name, 28, 600) + 20, 78, {
    size: 28,
    color: INK.muted,
  });
  const chapters = film.scenes.filter((s) => !dark(s.key));
  for (const [i, s] of chapters.entries()) {
    const x = RIGHT - 13 - (chapters.length - 1 - i) * 38;
    const e = ramp(t, s.start, 0.4);
    hex(ctx, x, 68, 12, { fill: INK.white, stroke: INK.strong, width: 3 });
    if (e) hex(ctx, x, 68, (s === scene ? 16 : 13) * e, { fill: s === scene ? INK.blue : INK.sky });
  }
}

/** Draws one moment of the video. The canvas must be 1920 by 1080. */
export function drawFrame(ctx: Ctx, film: Film, time: number, o: { captions: boolean }) {
  const t = clamp(time, 0, film.scenes.at(-1)?.end ?? 0);
  const at = Math.max(
    0,
    film.scenes.findLastIndex((s) => t >= s.start),
  );
  const scene = film.scenes[at];
  if (!scene) return;
  const next = film.scenes[at + 1];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = dark(scene.key) ? INK.navy : INK.canvas;
  ctx.fillRect(0, 0, W, H);
  if (!dark(scene.key)) chrome(ctx, film, scene, t);
  const wipes = next && dark(scene.key) !== dark(next.key);
  const leave = next && !wipes ? 1 - ramp(t, scene.end - 0.3, 0.3) : 1;
  group(ctx, { alpha: leave }, () => DRAW[scene.key](ctx, film, scene, t));

  const said = o.captions ? captionAt(film, t) : null;
  if (said) {
    const w = measure(ctx, said, 39) + 72;
    const onNavy = dark(scene.key);
    box(ctx, (W - w) / 2, 938, w, 74, { r: 20, fill: onNavy ? INK.white : INK.navy });
    text(ctx, said, W / 2, 989, {
      size: 39,
      align: "center",
      color: onNavy ? INK.navy : INK.white,
    });
  }
  if (scene.key !== "end")
    text(ctx, "Independent demo, not a Mirror Physics product", M, 1052, {
      size: 23,
      color: dark(scene.key) ? INK.slate : INK.muted,
    });
  if (wipes && t > scene.end - WIPE) {
    const p = clamp((t - scene.end + WIPE) / WIPE);
    const [x, y] = scene.key === "open" ? [HIVE.x, HIVE.y] : [W / 2, H / 2];
    hex(ctx, x, y, 2300 * p * p, { fill: dark(next.key) ? INK.navy : INK.canvas });
  }
}
