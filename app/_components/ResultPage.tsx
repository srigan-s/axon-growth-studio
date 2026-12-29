"use client";

import { Download } from "lucide-react";
import { useEffect, useRef } from "react";
import { howItWent, outcome, type Question, type Result, verdict } from "../../domain/pilot";
import { saveBlob, slug } from "../_lib/csv";
import {
  box,
  type Ctx,
  clip,
  fit,
  forgetWidths,
  hex,
  INK,
  loadFont,
  measure,
  paint,
  paragraph,
  text,
  tick,
} from "./film/draw";

/** An A4 page at 150 dots an inch. */
const [W, H, X] = [1240, 1754, 100];
const RIGHT = W - X;

interface Page {
  company: string;
  day: string;
  questions: readonly Question[];
  result: Result;
}

function mark(ctx: Ctx, x: number, y: number, r: number, right: boolean) {
  hex(
    ctx,
    x,
    y,
    r,
    right ? { fill: INK.green } : { fill: INK.amberPale, stroke: INK.amber, width: r / 9 },
  );
  if (right) return tick(ctx, x, y, r * 0.85, INK.white);
  const s = r * 0.32;
  ctx.beginPath();
  ctx.moveTo(x - s, y - s);
  ctx.lineTo(x + s, y + s);
  ctx.moveTo(x + s, y - s);
  ctx.lineTo(x - s, y + s);
  ctx.lineCap = "round";
  paint(ctx, { stroke: INK.amberInk, width: r * 0.17 });
  ctx.lineCap = "butt";
}

function draw(ctx: Ctx, { company, day, questions, result }: Page) {
  const n = questions.length;
  const isRight = (q: Question) => q.marks.at(-1)?.right === true;
  box(ctx, 0, 0, W, H, { r: 0, fill: INK.white });
  box(ctx, 0, 0, W, 16, { r: 0, fill: INK.blue });
  text(ctx, "Pilot result", X, 122, { size: 32, weight: 600, color: INK.blue });
  text(ctx, day, RIGHT, 122, { size: 28, color: INK.muted, align: "right" });
  const name = fit(ctx, company, { sizes: [72, 60, 48], width: W - 2 * X, max: 2, weight: 600 });
  let y = paragraph(ctx, name.lines, X, 218, { size: name.size, weight: 600, leading: 1.14 });

  y -= 6;
  box(ctx, X, y, W - 2 * X, 330, { r: 32, fill: INK.pale });
  const score = String(result.right);
  text(ctx, score, X + 48, y + 168, { size: 168, weight: 600, color: INK.greenInk });
  const after = X + 48 + measure(ctx, score, 168, 600) + 22;
  text(ctx, `of ${n} right`, after, y + 118, { size: 52, weight: 600 });
  text(ctx, verdict(result.right, result.target), after, y + 166, { size: 30, color: INK.muted });
  const half = Math.ceil(n / 2);
  const r = Math.min(42, 390 / (half * 2 + 1));
  for (const [i, q] of questions.entries()) {
    const row = i < half ? 0 : 1;
    const step = r * 1.86;
    const left = RIGHT - 48 - r - (half - 1) * step - step / 2;
    mark(ctx, left + (i % half) * step + (row * step) / 2, y + 92 + row * r * 1.62, r, isRight(q));
  }
  const bar = { x: X + 48, y: y + 232, w: W - 2 * X - 96, h: 34 };
  box(ctx, bar.x, bar.y, bar.w, bar.h, { r: 17, fill: INK.white, stroke: INK.border });
  box(ctx, bar.x, bar.y, (bar.w * result.right) / n, bar.h, { r: 17, fill: INK.green });
  const goal = bar.x + (bar.w * result.target) / n;
  box(ctx, goal - 4, bar.y - 12, 8, bar.h + 24, { r: 4, fill: INK.text });
  text(ctx, `Target ${result.target}`, Math.min(goal, RIGHT - 110), bar.y + 78, {
    size: 26,
    weight: 600,
    align: "center",
  });

  y += 398;
  for (const line of [
    "Their own scientist wrote the questions and marked every answer.",
    ...howItWent(result, n),
  ]) {
    text(ctx, line, X, y, { size: 30 });
    y += 46;
  }

  y += 36;
  text(ctx, "The questions", X, y, { size: 36, weight: 600 });
  y += 24;
  const row = Math.min(84, (H - 130 - y) / n);
  for (const q of questions) {
    const middle = y + row / 2;
    const said = outcome(q);
    const color = isRight(q) ? INK.greenInk : INK.amberInk;
    mark(ctx, X + 22, middle, 22, isRight(q));
    text(ctx, said, RIGHT, middle + 9, { size: 25, weight: 600, color, align: "right" });
    const room = W - 2 * X - 64 - measure(ctx, said, 25, 600) - 32;
    text(ctx, clip(ctx, q.ask, room, 29), X + 64, middle + 10, { size: 29 });
    y += row;
    box(ctx, X, y, W - 2 * X, 1.5, { r: 0, fill: INK.border });
  }
  text(
    ctx,
    "Results were typed in by hand. Axon Growth Studio is an independent demo, not a Mirror Physics product.",
    X,
    H - 62,
    { size: 21, color: INK.muted },
  );
}

/** One page to take to the next team. It is a picture, so it opens anywhere. Nothing is sent. */
export function ResultPage({ company, day, questions, result }: Page) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    void loadFont().then(() => {
      const ctx = canvas.current?.getContext("2d");
      if (!live || !ctx) return;
      forgetWidths();
      draw(ctx, { company, day, questions, result });
    });
    return () => {
      live = false;
    };
  }, [company, day, questions, result]);
  return (
    <div className="score-page">
      <canvas
        ref={canvas}
        width={W}
        height={H}
        role="img"
        aria-label={`One page about this pilot: ${company}, ${result.right} of ${questions.length} right. ${howItWent(result, questions.length).join(" ")}`}
      />
      <button
        type="button"
        className="btn btn-primary"
        onClick={() =>
          canvas.current?.toBlob((blob) => {
            if (blob) saveBlob(`${slug(company)}-pilot-result.png`, blob);
          }, "image/png")
        }
      >
        <Download size={15} aria-hidden /> Save this page
      </button>
    </div>
  );
}
