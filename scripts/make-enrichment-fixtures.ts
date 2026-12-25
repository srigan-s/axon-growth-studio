/* biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Builds sanitized PY2024 and participants fixtures from original CMS CSVs kept OUTSIDE the repo.
 *   bun run scripts/make-enrichment-fixtures.ts <py2024-original.csv> <participants-original.csv>
 * Column subsets only (allow-lists), original row order and cell text, LF line endings. Each manifest
 * records BOTH the original source SHA-256 and the sanitized fixture SHA-256 (intentionally different).
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { PARTICIPANTS_RETAINED } from "../domain/participants/parse";
import { PY2024_RETAINED } from "../domain/performance/py2024";

const [py2024Path, participantsPath] = process.argv.slice(2);
if (!py2024Path || !participantsPath) throw new Error("usage: <py2024.csv> <participants.csv>");

const sha = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const quote = (cell: string) => (/[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);

function build(opts: {
  inputPath: string;
  keep: readonly string[];
  outPath: string;
  manifestPath: string;
  manifest: Record<string, unknown>;
  derivation: string;
}) {
  const original = readFileSync(opts.inputPath);
  const rows = parse(original.toString("utf8"), {
    bom: true,
    relax_column_count: true,
  }) as string[][];
  const header = (rows[0] ?? []).map((name) => name.trim());
  const picks = opts.keep.map((name) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`column ${name} missing in ${opts.inputPath}`);
    return i;
  });
  const lines = [
    opts.keep.join(","),
    ...rows.slice(1).map((row) => picks.map((i) => quote((row[i] ?? "").trim())).join(",")),
  ];
  const body = `${lines.join("\n")}\n`;
  writeFileSync(opts.outPath, body, "utf8");
  const manifest = {
    ...opts.manifest,
    original: {
      ...(opts.manifest.original as object),
      sha256: sha(original),
      bytes: original.byteLength,
      rows: rows.length - 1,
      columns: header.length,
    },
    fixture: {
      path: opts.outPath,
      sha256: sha(Buffer.from(body, "utf8")),
      bytes: Buffer.byteLength(body, "utf8"),
      rows: rows.length - 1,
      columns: [...opts.keep],
    },
    derivation: opts.derivation,
  };
  writeFileSync(opts.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(
    opts.outPath,
    JSON.stringify({
      original: manifest.original.sha256,
      fixture: manifest.fixture.sha256,
      bytes: manifest.fixture.bytes,
    }),
  );
}

build({
  inputPath: py2024Path,
  keep: PY2024_RETAINED,
  outPath: "fixtures/py2024/py2024.sanitized.csv",
  manifestPath: "fixtures/py2024/manifest.json",
  manifest: {
    datasetKey: "mssp_py2024_results",
    period: { start: "2024-01-01", end: "2024-12-31" },
    original: {
      description:
        "CMS Medicare Shared Savings Program PY2024 Financial and Quality Results, corrected/revised 2026-07-17 (public)",
      url: "https://data.cms.gov/sites/default/files/2026-07/fb6ba14b-3450-47c2-8ff5-d1f2a5bdb3e3/PY_Financial_and_Quality_Results_2024_revised%202026_07_17.csv",
    },
  },
  derivation:
    "Column subset only: the 22 allow-listed organization-level columns, original row order and cell text (values trimmed of surrounding space). The other 167 columns are removed. No value edits. LF line endings. Not the original bytes: the two hashes are intentionally different.",
});

build({
  inputPath: participantsPath,
  keep: PARTICIPANTS_RETAINED,
  outPath: "fixtures/participants/participants.sanitized.csv",
  manifestPath: "fixtures/participants/manifest.json",
  manifest: {
    datasetKey: "mssp_participants",
    period: { start: "2026-01-01", end: "2026-12-31" },
    original: {
      description: "CMS Medicare Shared Savings Program 2026 ACO Participants (public)",
      url: "https://data.cms.gov/sites/default/files/2026-01/453bc69c-61a4-4030-8d03-e33895fd1cfd/PY2026_Medicare_Shared_Savings_Program_Participants.csv",
    },
  },
  derivation:
    "Two columns only (ACO_ID, Par_LBN: legal business name of ACO participant), original row order including the 41 exact duplicate rows. The 29 other columns, including every personal-contact and address column, are removed. No value edits. LF line endings. Not the original bytes: the two hashes are intentionally different.",
});
