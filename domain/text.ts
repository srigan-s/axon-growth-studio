const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  ndash: "-",
  mdash: "-",
};
/** Turns HTML entities such as &amp; and &#39; back into characters. */
export const decode = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith("#")) {
      const n =
        code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });

/** Text without its markup. Some records store their tags escaped, as &lt;sup&gt;. */
export const plain = (s: string, gap = "") =>
  decode(s)
    .replace(/<\/?[a-z][^>]*>/gi, gap)
    .replace(/\s+/g, " ")
    .trim();

/** "a", "a and b", "a, b and c". */
export const listed = (xs: readonly (string | number)[]) =>
  xs.length < 2 ? String(xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

/** The catalog talks about "the customer" in British spelling. The video and messages talk to a US team. */
export const yours = (s: string) =>
  s
    .replace(/\bthe customer's\b/g, "your")
    .replace(/\bthe customer sets\b/g, "you set")
    .replace(/\bby the customer\b/g, "by you")
    .replace(/\bcustomer-written\b/g, "of your")
    .replace(/\banalyse\b/g, "analyze")
    .replace(/\banalogues\b/g, "analogs")
    .replace(/\bspecialised\b/g, "specialized");
