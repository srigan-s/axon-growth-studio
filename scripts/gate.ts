/* biome-ignore-all lint/suspicious/noConsole: CLI script output */
import { spawnSync } from "node:child_process";

/**
 * Quality gate. Needs no accounts or credentials, and calls no data or AI provider. The browser tests
 * start a local Convex backend, whose program is downloaded once if it isn't cached. Placeholder env
 * values are used only so that `next build` can run without a Clerk or Convex account.
 */
const DUMMY_ENV = {
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_ZXhhbXBsZS10ZXN0LmNsZXJrLmFjY291bnRzLmRldiQ",
  CLERK_SECRET_KEY: "sk_test_DUMMY_NOT_A_REAL_KEY",
  NEXT_PUBLIC_CONVEX_URL: "http://127.0.0.1:3210",
} as const;

// Local Windows runs use the installed Edge; CI installs Playwright Chromium (PW_CHANNEL unset).
const BROWSER_ENV: Record<string, string> =
  process.platform === "win32" && !process.env.PW_CHANNEL ? { PW_CHANNEL: "msedge" } : {};

type Step = { name: string; cmd: string[]; env?: Record<string, string> };

const steps: Step[] = [
  { name: "frozen lockfile install", cmd: ["bun", "install", "--frozen-lockfile"] },
  { name: "format + lint (biome)", cmd: ["bun", "run", "lint"] },
  { name: "strict typecheck", cmd: ["bun", "run", "typecheck"] },
  { name: "unit + convex backend tests", cmd: ["bun", "run", "test"] },
  { name: "secret + contact-data scan", cmd: ["bun", "run", "secrets"] },
  { name: "production build", cmd: ["bun", "run", "build"], env: { ...DUMMY_ENV } },
  {
    name: "browser + accessibility tests",
    cmd: ["bun", "run", "e2e"],
    env: { ...DUMMY_ENV, ...BROWSER_ENV },
  },
];

const results: { name: string; ok: boolean; seconds: number }[] = [];
for (const step of steps) {
  const started = performance.now();
  console.log(`\n=== ${step.name} ===`);
  const [command, ...args] = step.cmd;
  const proc = spawnSync(command ?? "", args, {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, ...step.env },
  });
  const ok = proc.status === 0;
  results.push({ name: step.name, ok, seconds: (performance.now() - started) / 1000 });
  if (!ok) break;
}

console.log("\n=== gate summary ===");
for (const r of results)
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  (${r.seconds.toFixed(1)}s)`);
const failed = results.some((r) => !r.ok) || results.length < steps.length;
console.log(failed ? "\nGATE FAILED" : "\nGATE PASSED");
process.exit(failed ? 1 : 0);
