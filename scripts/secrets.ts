/* biome-ignore-all lint/suspicious/noConsole: CLI script output */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { findContactData } from "./lib/policy";

const lock = JSON.parse(readFileSync("tools.lock.json", "utf8")) as {
  gitleaks: { version: string };
};
const pinned = lock.gitleaks.version;

export function resolveGitleaks(): string {
  const exe = process.platform === "win32" ? "gitleaks.exe" : "gitleaks";
  const candidates = [
    process.env.GITLEAKS_BIN,
    join(homedir(), ".tools", "gitleaks", pinned, exe),
    exe,
  ].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ["version"], { encoding: "utf8" });
    if (probe.status === 0) {
      const found = probe.stdout.trim();
      if (found !== pinned) {
        throw new Error(`gitleaks ${found} found at ${candidate}, but ${pinned} is pinned`);
      }
      return candidate;
    }
  }
  throw new Error(
    `gitleaks ${pinned} not found. Install per docs/DEV_SETUP.md (or set GITLEAKS_BIN).`,
  );
}

function run(bin: string, args: string[]): number {
  const result = spawnSync(bin, args, { stdio: "inherit" });
  return result.status ?? 1;
}

function main(): number {
  const bin = resolveGitleaks();
  const common = ["--config", ".gitleaks.toml", "--redact", "--no-banner", "--exit-code", "1"];
  let failures = 0;
  console.log(`gitleaks ${pinned}: scanning working tree`);
  failures += run(bin, ["dir", ".", ...common]) === 0 ? 0 : 1;
  console.log("gitleaks: scanning git history");
  failures += run(bin, ["git", ".", ...common]) === 0 ? 0 : 1;

  console.log("policy: scanning tracked files for personal contact data");
  const tracked = spawnSync("git", ["ls-files", "-z"], { encoding: "utf8" }).stdout.split("\0");
  for (const file of tracked) {
    if (!file || file === "bun.lock" || !existsSync(file)) continue;
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (text.includes("\u0000")) continue;
    for (const finding of findContactData(text)) {
      console.error(`policy violation: ${finding.rule} pattern in ${file}:${finding.line}`);
      failures += 1;
    }
  }
  return failures === 0 ? 0 : 1;
}

if (process.argv[1]?.endsWith("secrets.ts")) process.exit(main());
