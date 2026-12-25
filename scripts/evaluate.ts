/**
 * Writes data/evaluation/results.json. Run: npm run evaluate
 * Add --live to look up the labelled records in their registries again and check the affiliation text.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { SnapshotFile } from "../convex/lib/snapshotTypes";
import { normalizeName } from "../domain/entity";
import { evaluate, type Labels } from "../domain/evaluation";
import { createHttp } from "../domain/sources/http";

const DIR = "data/evaluation";
const read = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const snapshot = read<SnapshotFile>("data/snapshot.json");
const labels = read<Labels>(`${DIR}/labels.json`);

async function checkAttribution() {
  const http = createHttp();
  const strings = (x: unknown): string[] =>
    typeof x === "string"
      ? [x]
      : x && typeof x === "object"
        ? Object.values(x).flatMap(strings)
        : [];
  let confirmed = 0;
  const unconfirmed: string[] = [];
  for (const s of labels.sources) {
    const [src, id] = s.externalId.includes(":") ? s.externalId.split(":") : ["", s.externalId];
    const raw = await http.json(
      s.provider === "openalex"
        ? `https://api.openalex.org/works/${id}?select=authorships`
        : `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:${id}%20AND%20SRC:${src}&format=json&resultType=core`,
    );
    // Only the affiliation text printed in the paper counts, not the registry's own institution match.
    const printed: string[] = [];
    JSON.stringify(raw, (k, v) => {
      if (k === "raw_affiliation_strings" || k === "affiliation") printed.push(...strings(v));
      return v;
    });
    const name = normalizeName(s.organization).replace(
      / (?:therapeutics|pharmaceuticals|institute)$/,
      "",
    );
    if (printed.some((p) => ` ${normalizeName(p)} `.includes(` ${name} `))) confirmed++;
    else unconfirmed.push(`${s.organization}: ${s.externalId}`);
  }
  return {
    checkedOn: new Date().toISOString().slice(0, 10),
    records: labels.sources.length,
    confirmed,
    unconfirmed,
  };
}

const file = `${DIR}/attribution.json`;
if (process.argv.includes("--live"))
  writeFileSync(file, `${JSON.stringify(await checkAttribution(), null, 1)}\n`);
const results = await evaluate(snapshot.organizations, labels, snapshot.builtOn);
writeFileSync(`${DIR}/results.json`, `${JSON.stringify(results, null, 1)}\n`);
process.stdout.write(`${JSON.stringify(results, null, 1)}\n`);
if (existsSync(file)) process.stdout.write(readFileSync(file, "utf8"));
