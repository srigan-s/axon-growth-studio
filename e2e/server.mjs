/**
 * Starts the app for the browser tests against a new, empty Convex backend in a temporary folder,
 * so the tests never touch the data in your own workspace. Needs no account.
 */
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { phoneServer } from "../scripts/phone.mjs";

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), "axon-e2e-"));
for (const p of ["convex", "domain", "data", "scripts", "package.json", "convex.json", "tsconfig.json"])
  cpSync(join(root, p), join(dir, p), {
    recursive: true,
    filter: (f) => !/\.test\.ts$|[/\\]convex[/\\]\.env/.test(f),
  });
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "junction");

// Cloud settings and provider keys must not reach the test backend.
const { CONVEX_DEPLOY_KEY, CONVEX_DEPLOYMENT, OPENAI_API_KEY, ANTHROPIC_API_KEY, SIXTYFOUR_API_KEY, ...clean } =
  process.env;
const env = { ...clean, CONVEX_AGENT_MODE: "anonymous" };
const setup = spawnSync("node", ["scripts/setup.mjs"], { cwd: dir, env, stdio: "inherit" });
const children = [];
let closing = false;
const stop = (code) => {
  if (closing) return;
  closing = true;
  // Each child leads its own group: Convex starts the database as a grandchild that outlives it.
  for (const c of children) {
    try {
      process.kill(process.platform === "win32" ? c.pid : -c.pid, "SIGTERM");
    } catch {}
  }
  setTimeout(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    process.exit(code);
  }, 1500);
};
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => stop(0));

if (setup.status !== 0) stop(1);
else {
  const local = Object.fromEntries(
    readFileSync(join(dir, ".env.local"), "utf8")
      .split("\n")
      .map((l) => /^([A-Z_]+)=([^#]*)/.exec(l))
      .filter(Boolean)
      .map((m) => [m[1], m[2].trim()]),
  );
  const start = (bin, args, options) => {
    const c = spawn("node", [join(root, "node_modules", bin), ...args], {
      stdio: "inherit",
      detached: process.platform !== "win32",
      ...options,
    });
    c.on("exit", (code) => stop(code ?? 1));
    children.push(c);
  };
  start("convex/bin/main.js", ["dev", "--typecheck", "disable"], { cwd: dir, env });
  const app = process.env.PORT ?? "3137";
  start("next/dist/bin/next", ["dev", "-H", "127.0.0.1", "-p", app], {
    cwd: root,
    env: { ...clean, ...local, E2E: "1" },
  });
  if (process.env.PHONE_PORT)
    phoneServer({ app: Number(app), backend: local.NEXT_PUBLIC_CONVEX_URL }).listen(
      Number(process.env.PHONE_PORT),
    );
}
