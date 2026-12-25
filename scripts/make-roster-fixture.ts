/* biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Builds the sanitized roster fixture from an original CMS roster CSV that lives OUTSIDE the repo.
 *   bun run scripts/make-roster-fixture.ts <path-to-original.csv>
 * Keeps only the 21 approved columns, in original column order and with original cell text, and writes
 * a manifest that records BOTH hashes: the original source SHA-256 and the sanitized fixture SHA-256.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { ROSTER_EXCLUDED_COLUMNS, ROSTER_RETAINED_COLUMNS } from "../domain/roster/columns";

const input = process.argv[2];
if (!input) throw new Error("usage: make-roster-fixture.ts <original.csv>");

const original = readFileSync(input);
const originalSha256 = createHash("sha256").update(original).digest("hex");
const rows = parse(original.toString("utf8"), { bom: true }) as string[][];
const header = rows[0] ?? [];
const keep = header
  .map((name, i) => ({ name, i }))
  .filter((c) => (ROSTER_RETAINED_COLUMNS as readonly string[]).includes(c.name));
if (keep.length !== ROSTER_RETAINED_COLUMNS.length)
  throw new Error("retained columns missing in source");

const quote = (cell: string) => (/[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);
const lines = rows.map((row) => keep.map((c) => quote(row[c.i] ?? "")).join(","));
const body = `${lines.join("\n")}\n`;
writeFileSync("fixtures/roster/mssp-roster-2026.sanitized.csv", body, "utf8");
const fixtureSha256 = createHash("sha256").update(Buffer.from(body, "utf8")).digest("hex");

const manifest = {
  datasetKey: "mssp_roster",
  period: { start: "2026-01-01", end: "2026-12-31" },
  original: {
    description: "CMS Medicare Shared Savings Program 2026 ACO roster (public)",
    url: "https://data.cms.gov/sites/default/files/2026-04/358ddf60-c203-41ef-a0c6-a62a79f466ee/PY2026_Medicare_Shared_Savings_Program_Organizations.csv",
    sha256: originalSha256,
    bytes: original.byteLength,
    rows: rows.length - 1,
    columns: header.length,
  },
  fixture: {
    path: "fixtures/roster/mssp-roster-2026.sanitized.csv",
    sha256: fixtureSha256,
    bytes: Buffer.byteLength(body, "utf8"),
    rows: rows.length - 1,
    columns: [...ROSTER_RETAINED_COLUMNS],
    excludedColumns: [...ROSTER_EXCLUDED_COLUMNS],
  },
  derivation:
    "Column subset only (21 approved columns, original order and cell text). The 11 contact, address and coordinate columns are removed. No value edits. Line endings normalized to LF. Not the original bytes: the two hashes are intentionally different.",
};
writeFileSync("fixtures/roster/manifest.json", `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ originalSha256, fixtureSha256, rows: manifest.fixture.rows }));
