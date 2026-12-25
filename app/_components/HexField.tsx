const COLUMNS = 34;
const ROWS = 15;
const STEP = 17;
const ROW_HEIGHT = STEP * 0.866;
const BLUES = ["#bedbff", "#51a2ff", "#2b7fff", "#155dfc", "#193cb8"];
const ORANGES = ["#ff8904", "#ff6900", "#f54900"];

/** Repeatable 0–1 noise, so the server and the browser draw the same picture. */
function noise(x: number, y: number) {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function hexagon(cx: number, cy: number, radius: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");
}

/** A field of cells: blue terrain (what is known) under a rising orange line (growth). */
const cells = Array.from({ length: ROWS * COLUMNS }, (_, index) => {
  const row = Math.floor(index / COLUMNS);
  const column = index % COLUMNS;
  const t = column / (COLUMNS - 1);
  const height = ROWS - 1 - row;
  const terrain =
    1 + 6.5 * t * t + 2.2 * Math.sin(column * 0.55) * (0.4 + t) + 1.6 * noise(column, 3);
  const line = 2.5 + 10.5 * t ** 1.7 + 0.9 * Math.sin(column * 0.4);
  const grain = noise(column, row);
  const depth = terrain - height;
  const fade = Math.min(1, column / 6);
  let fill: string | undefined;
  let size = 0.54;
  if (Math.abs(height - line) < 0.75 && t > 0.12) {
    fill = ORANGES[Math.floor(grain * ORANGES.length)];
    if (grain > 0.8) size = 0.3;
  } else if (depth > 0 && grain < fade) {
    fill = BLUES[Math.min(BLUES.length - 1, Math.floor(depth * 0.55 + grain * 2))];
    if (depth < 1 && grain > 0.5) size = 0.32;
  } else if (depth > -1.6 && grain > 0.72) {
    fill = BLUES[0];
    size = 0.22;
  }
  if (!fill) return null;
  const cx = column * STEP + (row % 2 ? STEP / 2 : 0) + STEP / 2;
  const cy = row * ROW_HEIGHT + STEP / 2;
  return { key: index, fill, points: hexagon(cx, cy, STEP * size) };
}).filter((cell) => cell !== null);

export function HexField({ className }: { className?: string | undefined }) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${(COLUMNS + 0.5) * STEP} ${ROWS * ROW_HEIGHT + 2}`}
      aria-hidden="true"
    >
      {cells.map((cell) => (
        <polygon key={cell.key} points={cell.points} fill={cell.fill} />
      ))}
    </svg>
  );
}
