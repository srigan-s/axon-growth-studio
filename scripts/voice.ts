/**
 * Records the sentences the demo video can say and saves their lengths for the timeline. Only sentences
 * whose words changed are recorded again; `--all` redoes every one. Needs uv and ffmpeg.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { allLines, clipId } from "../domain/film";

const root = join(import.meta.dirname, "..");
const folder = join(root, "public", "film");
const manifest = join(root, "domain", "film-voice.json");
const known: { voice: string; clips: Record<string, number> } = JSON.parse(
  readFileSync(manifest, "utf8"),
);
const lines = Object.fromEntries(allLines().map((text) => [clipId(text), text]));
const have = (id: string) =>
  !process.argv.includes("--all") && id in known.clips && existsSync(join(folder, `${id}.mp3`));
const missing = Object.fromEntries(Object.entries(lines).filter(([id]) => !have(id)));

const run = spawnSync("uv", ["run", "-q", join(root, "scripts", "voice.py"), folder], {
  input: JSON.stringify(missing),
  stdio: ["pipe", "pipe", "inherit"],
  encoding: "utf8",
});
if (run.status !== 0) process.exit(run.status ?? 1);
const clips: Record<string, number> = { ...known.clips, ...JSON.parse(run.stdout) };

for (const file of readdirSync(folder))
  if (/^[0-9a-f]{8}\.mp3$/.test(file) && !(file.slice(0, 8) in lines))
    unlinkSync(join(folder, file));
const kept = Object.keys(lines)
  .sort()
  .map((id) => [id, clips[id]]);
writeFileSync(
  manifest,
  `${JSON.stringify({ voice: known.voice, clips: Object.fromEntries(kept) }, null, 2)}\n`,
);
process.stdout.write(`${Object.keys(missing).length} recorded, ${kept.length} in all\n`);
