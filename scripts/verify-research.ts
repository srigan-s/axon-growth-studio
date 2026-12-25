/* biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Re-fetches the public source pages cited by recorded research runs and checks each supporting excerpt
 * against the retrieved text. Free, read-only GETs of public URLs; no model calls. Output:
 * fixtures/research/verification.json (outcome per finding and URL, with the check date).
 *  Usage: bun run scripts/verify-research.ts <tmpdir>
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../domain/research/types";
import { type VerificationOutcome, verifyExcerpt } from "../domain/research/verification";

const tmp = process.argv[2] ?? ".";
const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&#x27;/g, "'");
const htmlToText = (html: string) =>
  decode(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );

type Page = { text: string | null; format: "text" | "pdf_or_binary" };
const cache = new Map<string, Page>();
async function load(url: string): Promise<Page> {
  const hit = cache.get(url);
  if (hit) return hit;
  let page: Page = { text: null, format: "text" };
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(25_000),
      redirect: "follow",
      headers: {
        "user-agent": "growth-studio-source-verifier/1.0",
        accept: "text/html,application/pdf,*/*",
      },
    });
    const type = res.headers.get("content-type") ?? "";
    if (res.ok && type.includes("pdf")) {
      const file = join(tmp, `v-${cache.size}.pdf`);
      writeFileSync(file, new Uint8Array(await res.arrayBuffer()));
      const out = spawnSync("pdftotext", ["-layout", file, "-"], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      page =
        out.status === 0 && out.stdout.length > 200
          ? { text: out.stdout, format: "text" }
          : { text: null, format: "pdf_or_binary" };
    } else if (res.ok && (type.includes("html") || type.includes("text"))) {
      page = { text: htmlToText(await res.text()), format: "text" };
    } else if (res.ok) page = { text: null, format: "pdf_or_binary" };
  } catch {
    page = { text: null, format: "text" };
  }
  cache.set(url, page);
  return page;
}

const checkedAt = new Date().toISOString();
const out: Record<string, { findingId: string; url: string; outcome: VerificationOutcome }[]> = {};
for (const file of readdirSync("fixtures/research").filter((f) => /^A\d+\.json$/.test(f))) {
  const rec = JSON.parse(readFileSync(join("fixtures/research", file), "utf8")) as {
    externalId: string;
    result: { findings: Finding[] };
  };
  const rows: { findingId: string; url: string; outcome: VerificationOutcome }[] = [];
  for (const f of rec.result.findings) {
    for (const s of f.sources) {
      const page = await load(s.url);
      rows.push({
        findingId: f.id,
        url: s.url,
        outcome: verifyExcerpt(s.excerpt, page.text, page.format),
      });
    }
  }
  out[rec.externalId] = rows;
  const c = rows.reduce<Record<string, number>>(
    (a, r) => ({ ...a, [r.outcome]: (a[r.outcome] ?? 0) + 1 }),
    {},
  );
  console.log(rec.externalId, JSON.stringify(c));
}
writeFileSync(
  "fixtures/research/verification.json",
  `${JSON.stringify({ checkedAt, method: "refetch of cited public URLs by scripts/verify-research.ts", checks: out }, null, 2)}\n`,
);
