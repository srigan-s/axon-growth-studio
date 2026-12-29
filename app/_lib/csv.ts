export type Cell = string | number | boolean | null | undefined;

/** RFC 4180 quoting. Text that a spreadsheet would run as a formula is prefixed so it stays text. */
export function toCsv(header: string[], rows: Cell[][]): string {
  const cell = (c: Cell) => {
    if (c === null || c === undefined) return "";
    if (typeof c !== "string") return String(c);
    const safe = /^[=+\-@\t\r]/.test(c) ? `'${c}` : c;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return `${[header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}

export const download = (name: string, content: string, type = "text/csv") =>
  saveBlob(name, new Blob([content], { type: `${type};charset=utf-8` }));

export function saveBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  // Safari drops a large file if its address goes away while it is still being saved.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
