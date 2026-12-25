/** Runs the app and, for a local deployment, the Convex backend beside it. Ctrl-C stops both. */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const env = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
if (!/^CONVEX_DEPLOYMENT=/m.test(env)) {
  process.stderr.write("No backend is configured. Run `npm run setup` first.\n");
  process.exit(1);
}
const local = /^CONVEX_DEPLOYMENT=(anonymous|local):/m.test(env);
const child = spawn(
  "npx",
  ["convex", "dev", "--start", `next dev -p ${process.env.PORT ?? 3000}`],
  {
    stdio: "inherit",
    env: { ...process.env, ...(local ? { CONVEX_AGENT_MODE: "anonymous" } : {}) },
  },
);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s));
child.on("exit", (code) => process.exit(code ?? 0));
