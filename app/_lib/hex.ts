/** Points of a pointy-top hexagon, for an SVG polygon. */
export function hexagon(cx: number, cy: number, radius: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");
}

/** A tick for a 40 by 44 hexagon. */
export const TICK = "M12 22.5 17.5 28 28 17";

const RING = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const;
/** Centres of `n` hexagons of radius 8 packed in rings around the first. */
export function honeycomb(n: number): { x: number; y: number }[] {
  const cells: { q: number; r: number }[] = [{ q: 0, r: 0 }];
  for (let ring = 1; cells.length < n; ring++) {
    let [q, r] = [0, -ring];
    for (const [dq, dr] of RING)
      for (let step = 0; step < ring; step++) {
        cells.push({ q, r });
        q += dq;
        r += dr;
      }
  }
  return cells.slice(0, n).map(({ q, r }) => ({ x: (q + r / 2) * 14.6, y: r * 12.7 }));
}
