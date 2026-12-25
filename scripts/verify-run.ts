/* biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Verification re-fetch for ONE live run's cited public sources (the same method used for the first
 * three runs by scripts/verify-research.ts). Free GETs of public https URLs; no model calls.
 *  1. bunx convex run research:listForOrganization '{...}' --identity '...' > run.json
 *  2. bun run scripts/verify-run.ts run.json rows.json <tmpdir>
 *  3. bunx convex run research:recordChecks '{"workspaceId":"...","externalId":"...","checkedAt":N,"rows":<rows.json>}'
 * Rows are appended as method "refetch" evidence checks; nothing is deleted or overwritten.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../domain/research/types";
import { type VerificationOutcome, verifyExcerpt } from "../domain/research/verification";

const [input, output, tmp = "."] = process.argv.slice(2);
if (!input || !output) throw new Error("usage: verify-run.ts <run.json> <rows.json> [tmpdir]");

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
/** Public https only: never localhost, private ranges or raw IPs. */
const isPublicHttps = (raw: string): boolean => {
  try {
    const u = new URL(raw);
    return (
      u.protocol === "https:" &&
      u.hostname.includes(".") &&
      !/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) &&
      !/(^|\.)localhost$|\.local$|\.internal$/.test(u.hostname)
    );
  } catch {
    return false;
  }
};

type Page = { text: string | null; format: "text" | "pdf_or_binary" };
const cache = new Map<string, Page>();
async function load(url: string): Promise<Page> {
  const hit = cache.get(url);
  if (hit) return hit;
  let page: Page = { text: null, format: "text" };
  if (isPublicHttps(url)) {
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
  }
  cache.set(url, page);
  return page;
}

const runs = JSON.parse(readFileSync(input, "utf8")) as {
  status: string;
  result: { findings: Finding[] } | null;
}[];
const run = runs[0];
if (!run || run.status !== "completed" || !run.result) throw new Error("latest run not completed");
const rows: { findingId: string; url: string; outcome: VerificationOutcome }[] = [];
for (const f of run.result.findings)
  for (const s of f.sources) {
    const page = await load(s.url);
    rows.push({
      findingId: f.id,
      url: s.url,
      outcome: verifyExcerpt(s.excerpt, page.text, page.format),
    });
  }
writeFileSync(output, JSON.stringify(rows));
console.log(rows.map((r) => `${r.findingId} ${r.outcome} ${r.url.slice(0, 80)}`).join("\n"));
