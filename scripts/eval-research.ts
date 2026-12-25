/* biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Before/after evaluation of the three recorded research runs: policy v1 (any sourced fact counts)
 * versus policy v2 (eligible evidence only). Offline; reads fixtures. Usage: bun run scripts/eval-research.ts
 */
import { readFileSync } from "node:fs";
import { loadPreview } from "../app/_lib/devPreview";
import { participantNamesOf, qualify, rosterFactsOf } from "../domain/qualification/assemble";
import { checkKey, makeAssessor } from "../domain/research/assess";
import { assessFindings, evidenceFrom } from "../domain/research/evidence";
import type { ResearchResult } from "../domain/research/types";

const checks = JSON.parse(readFileSync("fixtures/research/verification.json", "utf8"))
  .checks as Record<string, { findingId: string; url: string; outcome: never }[]>;
const preview = await loadPreview();
for (const id of ["A1033", "A2542", "A4641"]) {
  const rec = JSON.parse(readFileSync(`fixtures/research/${id}.json`, "utf8")) as {
    completedAt: string;
    result: ResearchResult;
  };
  const detail = preview.details.get(id);
  if (!detail) continue;
  const name = detail.organization.name;
  const names = detail.participants.names;
  const assessor = makeAssessor(
    { externalId: id, name, participantNames: names },
    new Map((checks[id] ?? []).map((r) => [checkKey(r.findingId, r.url), r.outcome])),
  );
  const v1 = evidenceFrom(id, rec.completedAt, rec.result, () => ({
    attribution: { attribution: "direct", basis: "v1" },
    verification: { outcome: "verified", url: null },
  }));
  const v2 = evidenceFrom(id, rec.completedAt, rec.result, assessor);
  const base = (research: typeof v1 | null) =>
    detail.qualification &&
    qualify({
      externalId: id,
      roster: rosterFactsOf(
        "active",
        detail.organization.track,
        detail.organization.aip,
        detail.organization.pss,
        null,
      ),
      py2024Cells: null,
      participantCells: null,
      research,
      asOf: rec.completedAt.slice(0, 10),
    });
  void base;
  void participantNamesOf;
  console.log(`\n== ${id} ${name}`);
  const a = assessFindings(rec.result, assessor);
  for (const f of rec.result.findings) {
    const x = a[f.id];
    console.log(
      `${f.id} ${f.kind.padEnd(10)} ${f.topic.padEnd(9)} ${x?.attribution.attribution.padEnd(16)} ${x?.verification.outcome.padEnd(18)} ${x?.eligible ? "ELIGIBLE" : "-"}  ${f.statement.slice(0, 70)}`,
    );
  }
  console.log(`v1 facts: ${v1.facts.length}  v2 eligible facts: ${v2.facts.length}`);
}
