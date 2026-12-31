import { CAPABILITIES } from "./capabilities";
import { DEMOS, type Demo, type demoToSend, spot, why } from "./examples";
import {
  demoLines,
  narrate,
  SCENES,
  SCRIPTS,
  type SceneKey,
  type WorkflowScript,
} from "./film-script";
import voice from "./film-voice.json";
import { WORKFLOWS } from "./taxonomy";
import { decode, yours } from "./text";
import { estimateValue, exampleInputs, type ValueEstimate, type ValueInputs } from "./value";

/** The demo video is always exactly two minutes. Everything on screen is worked out from a time in seconds. */
export const FILM_SECONDS = 120;
const LEAD = 0.6;
const GAP = 0.3;
const TAIL = 0.5;
const CREDITS = 4.5;
/** Where spare seconds go. Scenes with the most to read get the most. */
const WEIGHT: Record<SceneKey, number> = {
  open: 1.6,
  evidence: 1.5,
  today: 0.8,
  axon: 1,
  demo: 1,
  proof: 1,
  time: 1,
  money: 1,
  pilot: 2.5,
  end: 0,
};

export interface Line {
  id: string;
  text: string;
  start: number;
  end: number;
}
export interface Scene {
  key: SceneKey;
  start: number;
  end: number;
  lines: Line[];
}
export interface Quote {
  text: string;
  /** The highlighted part of `text`. Equal when there is nothing to highlight. */
  from: number;
  to: number;
  source: string;
  sourceType: string;
  date: string | null;
  url: string;
}
/** A public Axon demo. A general example has no reason and no quote. */
export interface FilmDemo {
  demo: Demo;
  why: string | null;
  quote: Quote | null;
}
export interface Film {
  company: string;
  key: string;
  /** Mirror Physics lists the tools but does not describe the workflow, so wording stays conditional. */
  confirm: boolean;
  sourceCount: number;
  quotes: Quote[];
  /** Null when no public demo shows this work. The video then has no scene for it. */
  demo: FilmDemo | null;
  script: WorkflowScript;
  value: ValueInputs;
  own: boolean;
  estimate: ValueEstimate;
  pilot: { task: string; success: string[] };
  scenes: Scene[];
  captions: { text: string; start: number; end: number }[];
}

export interface FilmSource {
  key: string;
  title: string;
  url: string;
  sourceType: string;
  publishedAt: string | null;
}
export interface FilmOpportunity {
  capabilityKey: string;
  observed: { excerpt: string; sourceKey: string }[];
  value?: ValueInputs | undefined;
}

/** A short, stable name for a sentence's recording (32-bit FNV-1a). Any change to the words changes it. */
export function clipId(text: string): string {
  let h = 0x811c9dc5;
  for (const c of new TextEncoder().encode(text)) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}
const CLIPS: Record<string, number> = voice.clips;
export const hasClip = (text: string) => clipId(text) in CLIPS;
const seconds = (text: string) => CLIPS[clipId(text)] ?? text.length / 18;

/** Every sentence any video can say, once each. */
export function allLines(): string[] {
  const lines = new Set<string>();
  for (const c of CAPABILITIES)
    if (SCRIPTS[c.key])
      for (const own of [false, true])
        for (const scene of Object.values(
          narrate(c.key, own, c.verificationStatus !== "documented"),
        ))
          for (const line of scene) lines.add(line);
  for (const demo of DEMOS)
    for (const matched of [false, true])
      for (const line of demoLines(demo, matched)) lines.add(line);
  return [...lines];
}

/** Plain characters only: entities, tags and simple LaTeX come out of stored titles and abstracts. */
export const plain = (s: string) =>
  decode(decode(s))
    .replace(/<[^>]*>/g, "")
    // Math marks only: "$5 million, up from $3 million" keeps its dollar signs.
    .replace(/\$([^$]*)\$/g, (all, math) => (/^\s*[\d.,]/.test(math) ? all : math))
    .replace(/\\(?:text\w*|math\w*|emph)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
const loose = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** At most `room` characters around the matched phrase, cut between words and marked with an ellipsis. */
function excerptAround(text: string, at: number, length: number, room = 190) {
  if (text.length <= room) return { text, from: at, to: at + length };
  let a = Math.max(0, Math.min(at - (room - length) / 2, text.length - room));
  let b = Math.min(text.length, a + room);
  // Start at a sentence when one begins close enough to keep the phrase in view.
  const sentence = text.lastIndexOf(". ", at);
  if (sentence >= 0 && at + length - sentence < room) {
    a = sentence + 2;
    b = Math.min(text.length, a + room);
  } else if (at + length < room) {
    a = 0;
    b = room;
  }
  if (a > 0 && !/\s/.test(text[Math.floor(a) - 1] ?? " ")) a = text.indexOf(" ", a) + 1;
  a = Math.floor(a);
  if (b < text.length) b = text.lastIndexOf(" ", b);
  const head = a > 0 && !/[.!?]\s$/.test(text.slice(0, a)) ? "… " : "";
  const body = text.slice(a, b).trimEnd();
  const tail = b < text.length && !/[.!?]$/.test(body) ? " …" : "";
  const from = Math.max(0, at - a) + head.length;
  return { text: head + body + tail, from, to: Math.min(from + length, (head + body).length) };
}

const HEDGED =
  /\bwithout (?:requiring|the need)\b|\bimpractical\b|\binsufficient\b|\bunable\b|\bfails? to\b/i;

/** Up to three quotes that say the most, each from a different source. Words are never changed, only shortened. */
export function pickQuotes(
  observed: { excerpt: string; sourceKey: string }[],
  sources: FilmSource[],
  workflowKeys: string[],
  max = 3,
): Quote[] {
  const byKey = new Map(sources.map((s) => [s.key, s]));
  const terms = WORKFLOWS.filter((w) => workflowKeys.includes(w.key));
  const seen = new Set<string>();
  const found = observed.flatMap((o) => {
    const s = byKey.get(o.sourceKey);
    const text = plain(o.excerpt);
    if (!s || !text) return [];
    const title = plain(s.title);
    const isTitle = loose(title).includes(loose(text));
    const m = terms.map((w) => w.re.exec(text)).find((x) => x) ?? null;
    const ours = /\b(?:we|our|us)\b/i.test(text);
    const whole = /^["“'(]?[\p{Lu}\d]/u.test(text) && /[.!?]["”')]?$/.test(text);
    const score =
      (ours ? 3 : 0) +
      (ours && s.sourceType === "website" ? 2 : 0) +
      (isTitle ? 0 : 2) +
      (whole ? 1 : isTitle ? 0 : -3) +
      (text.length > 260 ? -2 : 0) +
      (HEDGED.test(text) ? -4 : 0) +
      (m ? 1 : 0);
    const quote: Quote = {
      ...excerptAround(text, m?.index ?? 0, m?.[0].length ?? 0),
      source: title,
      sourceType: s.sourceType,
      date: s.publishedAt,
      url: s.url,
    };
    return [{ quote, score, text: loose(text), title: loose(title) }];
  });
  return found
    .sort((a, b) => b.score - a.score || (b.quote.date ?? "").localeCompare(a.quote.date ?? ""))
    .filter((q) => {
      if (seen.has(q.text) || seen.has(q.title)) return false;
      seen.add(q.text).add(q.title);
      return true;
    })
    .slice(0, max)
    .map((q) => q.quote);
}

/** The demo, and the sentence in the team's own sources that it was picked for. */
function filmDemo(
  { demo, match }: NonNullable<ReturnType<typeof demoToSend>>,
  sources: FilmSource[],
): FilmDemo {
  if (!match) return { demo, why: null, quote: null };
  const { title, url, date, names, words } = match.proof;
  const text = plain(match.proof.quote);
  const hit = spot({ names, ...(words ? { words: plain(words) } : {}) }, text);
  return {
    demo,
    why: why(match, "your"),
    quote: {
      ...excerptAround(text, hit?.at ?? 0, hit?.length ?? 0, 150),
      source: plain(title),
      // Anything that isn't stored was read by the paper check.
      sourceType: sources.find((s) => s.url === url)?.sourceType ?? "publication",
      date,
      url,
    },
  };
}

/** Lays the sentences out over exactly two minutes, sharing spare seconds between pauses and scene endings. */
function schedule(words: Record<SceneKey, string[]>): Scene[] {
  const keys = SCENES.filter((k) => k === "end" || words[k].length);
  const need = (k: SceneKey) =>
    k === "end"
      ? CREDITS
      : LEAD +
        TAIL +
        words[k].reduce((n, t) => n + seconds(t), 0) +
        GAP * Math.max(0, words[k].length - 1);
  const spare = Math.max(0, FILM_SECONDS - keys.reduce((n, k) => n + need(k), 0));
  const weights = keys.reduce((n, k) => n + WEIGHT[k], 0);
  let t = 0;
  return keys.map((key, i) => {
    const start = t;
    const extra = (spare * WEIGHT[key]) / weights;
    const gaps = Math.max(1, words[key].length - 1);
    const gap = GAP + Math.min(0.9, (extra * 0.6) / gaps);
    let at = start + LEAD;
    const lines = words[key].map((text) => {
      const line = { id: clipId(text), text, start: at, end: at + seconds(text) };
      at = line.end + gap;
      return line;
    });
    t = i === keys.length - 1 ? FILM_SECONDS : start + need(key) + extra;
    return { key, start, end: t, lines };
  });
}

const CAPTION = 66;
/** Breaks a sentence into short captions at natural pauses, timed by how far through the sentence they are. */
function captionsFor(line: Line) {
  const out: { text: string; start: number; end: number }[] = [];
  const rate = (line.end - line.start) / line.text.length;
  let from = 0;
  while (from < line.text.length) {
    let to = line.text.length;
    const parts = Math.ceil((to - from) / CAPTION);
    if (parts > 1) {
      const ideal = from + (to - from) / parts;
      let best = -1;
      let cost = Number.POSITIVE_INFINITY;
      for (let i = from + 12; i <= Math.min(from + CAPTION, line.text.length - 1); i++) {
        if (line.text[i] !== " ") continue;
        const c = Math.abs(i - ideal) - (/[,:]/.test(line.text[i - 1] ?? "") ? 16 : 0);
        if (c < cost) {
          cost = c;
          best = i;
        }
      }
      if (best > 0) to = best;
    }
    out.push({
      text: line.text.slice(from, to).trim(),
      start: line.start + from * rate,
      end: line.start + to * rate,
    });
    from = to + 1;
  }
  return out;
}

/** The matches a video can be made about. A possible competitor gets none, so nobody sends them our case by mistake. */
export const filmMatches = <T extends { capabilityKey: string; review: string }>(
  disposition: string,
  opportunities: readonly T[],
): T[] =>
  disposition === "potential_competitor"
    ? []
    : opportunities.filter((o) => o.review !== "dismissed" && o.capabilityKey in SCRIPTS);

export function buildFilm(input: {
  company: string;
  opportunity: FilmOpportunity;
  sources: FilmSource[];
  /** How many sources were read, when only the quoted ones are passed in. */
  sourceCount?: number;
  demo?: ReturnType<typeof demoToSend>;
}): Film {
  const { company, opportunity: o, sources } = input;
  const entry = CAPABILITIES.find((c) => c.key === o.capabilityKey);
  const script = SCRIPTS[o.capabilityKey];
  if (!entry || !script || entry.verificationStatus === "not_documented")
    throw new Error(`No video for ${o.capabilityKey}`);
  // A team that entered no hours has nothing to show yet, so it sees the labelled example.
  const own = !!o.value && estimateValue(o.value).hoursHigh > 0;
  const value = own && o.value ? o.value : exampleInputs(entry.key);
  const confirm = entry.verificationStatus !== "documented";
  const demo = input.demo ? filmDemo(input.demo, sources) : null;
  const said = demo ? demoLines(demo.demo, !!demo.why) : [];
  const scenes = schedule(narrate(entry.key, own, confirm, said));
  return {
    company,
    key: entry.key,
    confirm,
    sourceCount: input.sourceCount ?? sources.length,
    quotes: pickQuotes(o.observed, sources, entry.workflowKeys),
    demo,
    script,
    value,
    own,
    estimate: estimateValue(value),
    pilot: { task: yours(entry.pilot.task), success: entry.pilot.success.map(yours) },
    scenes,
    captions: scenes.flatMap((s) => s.lines.flatMap(captionsFor)),
  };
}

export const captionAt = (film: Film, t: number) =>
  film.captions.findLast((c) => t >= c.start && t < c.end + 0.25)?.text ?? null;

/** When a phrase is spoken, judged by how far through its line it starts. */
export function cue(scene: Scene, phrase: string): number {
  for (const l of scene.lines) {
    const i = l.text.indexOf(phrase);
    if (i >= 0) return l.start + ((l.end - l.start) * i) / l.text.length;
  }
  return scene.start;
}
