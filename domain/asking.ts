import { NOT_COVERED, SAME, WAYS } from "./ways";

/**
 * Works out which answer a question is after. It learns from the examples in `ways.ts`, once, the first time
 * it is asked: every word, pair of neighbouring words and group of words with the same meaning gets a weight
 * for every answer (logistic regression). The same examples always give the same weights, so the same
 * question always gets the same answer, and nothing leaves this computer.
 */

export interface Guess {
  /** The answer's key, or null when it reads like something nobody here can answer. */
  key: string | null;
  /** 0 to 1. */
  sure: number;
}

const ROUNDS = 8;
const PACE = 4;
/** Shorter words are left alone: too many of them are one letter apart. */
const TYPO = 5;

const wordsIn = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f’'‘]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const stem = (word: string) =>
  word
    .replace(/(?<=..)(?:ing|ed)$/, "")
    .replace(/(?<=..)ies$/, "y")
    .replace(/(?<=..)s$/, "")
    .replace(/(?<=..)e$/, "");

const MEANING = new Map<string, string>();
for (const line of SAME.trim().split("\n")) {
  const words = wordsIn(line);
  for (const w of words) if (!MEANING.has(stem(w))) MEANING.set(stem(w), words[0] as string);
}

/** One wrong, missing, extra or swapped letter. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const x = a.slice(i);
  const y = b.slice(i);
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}

/** What a question is made of: its words, their meanings, and which come next to each other. */
function features(words: string[]): Map<string, number> {
  const found = new Map<string, number>();
  const add = (name: string, amount: number) => found.set(name, (found.get(name) ?? 0) + amount);
  const stems = words.map(stem);
  const meanings = stems.map((s) => MEANING.get(s) ?? s);
  for (const s of stems) {
    add(s, 0.8);
    if (MEANING.has(s)) add(`=${MEANING.get(s)}`, 1);
  }
  const ends = (list: string[]) => ["^", ...list, "$"];
  const pairs = (list: string[]) =>
    ends(list)
      .slice(1)
      .map((w, i) => `${ends(list)[i]} ${w}`);
  const plain = pairs(stems);
  for (const p of plain) add(p, 0.5);
  pairs(meanings).forEach((p, i) => {
    if (p !== plain[i]) add(`=${p}`, 0.4);
  });
  return found;
}

function learn() {
  const keys: (string | null)[] = [...Object.keys(WAYS), null];
  const examples = [...Object.values(WAYS), NOT_COVERED].flatMap((ways, key) =>
    ways.split("|").map((way) => ({ key, words: wordsIn(way) })),
  );
  const ids = new Map<string, number>();
  const heardIn: Set<number>[] = [];
  const read = examples.map(({ key, words }) =>
    [...features(words)].map(([name, amount]): [number, number] => {
      const id = ids.get(name) ?? ids.size;
      if (id === ids.size) {
        ids.set(name, id);
        heardIn.push(new Set());
      }
      heardIn[id]?.add(key);
      return [id, amount];
    }),
  );
  // A word heard in many kinds of question says little about any of them.
  const telling = heardIn.map((s) => Math.sqrt(Math.log(1 + keys.length / s.size)));
  const scaled = (question: [number, number][]) => {
    const all = question.map(([id, n]): [number, number] => [id, n * (telling[id] as number)]);
    const size = Math.sqrt(all.reduce((sum, [, n]) => sum + n * n, 0)) || 1;
    return all.map(([id, n]): [number, number] => [id, n / size]);
  };

  const width = keys.length;
  const weights = new Float32Array(ids.size * width);
  const start = new Float32Array(width);
  const chances = new Float64Array(width);
  const weigh = (question: [number, number][]) => {
    chances.set(start);
    for (const [id, n] of question)
      for (let k = 0; k < width; k++) chances[k]! += n * weights[id * width + k]!;
    const top = Math.max(...chances);
    let sum = 0;
    for (let k = 0; k < width; k++) sum += chances[k] = Math.exp(chances[k]! - top);
    for (let k = 0; k < width; k++) chances[k]! /= sum;
    return chances;
  };

  const questions = read.map(scaled);
  // A fixed shuffle, so the weights come out the same every time.
  let seed = 1;
  const order = questions.map((_, i) => i);
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = order.length - 1; i > 0; i--) {
      seed = (seed * 16807) % 2147483647;
      const j = seed % (i + 1);
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const step = PACE / (1 + round * 0.1);
    for (const i of order) {
      const question = questions[i]!;
      const miss = weigh(question);
      miss[examples[i]!.key]! -= 1;
      for (let k = 0; k < width; k++) {
        const by = step * miss[k]!;
        if (Math.abs(by) < step / 1000) continue;
        start[k]! -= by * 0.05;
        for (const [id, n] of question) weights[id * width + k]! -= by * n;
      }
    }
  }

  const known = new Set([...examples.flatMap((e) => e.words), ...wordsIn(SAME)]);
  const roots = new Set([...known].map(stem));
  const spelled = (word: string) =>
    word.length < TYPO || known.has(word)
      ? word
      : ([...known].find((k) => k.length >= TYPO - 1 && near(word, k)) ?? word);

  return (text: string): Guess[] => {
    const words = wordsIn(text).map(spelled);
    const heard = [...features(words)].flatMap(([name, n]): [number, number][] => {
      const id = ids.get(name);
      return id === undefined ? [] : [[id, n]];
    });
    // Words it has never met make it less sure, because the question may be about something else.
    const understood = words.filter((w) => roots.has(stem(w))).length / words.length;
    return heard.length
      ? [...weigh(scaled(heard))]
          .map((sure, k) => ({ key: keys[k] ?? null, sure: sure * understood }))
          .sort((a, b) => b.sure - a.sure)
      : [];
  };
}

let learned: ReturnType<typeof learn> | null = null;

/** Which answers a question could be after, surest first. Empty when none of its words are known. */
export function guess(question: string): Guess[] {
  learned ??= learn();
  return learned(question);
}
