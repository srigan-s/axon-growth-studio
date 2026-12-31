/**
 * Runs the app and, for a local deployment, the Convex backend beside it, the pages a phone can open and
 * the AI model on this computer, once `npm run model` has set that up.
 * Ctrl-C stops them all. The app itself answers this computer only: local mode signs in whoever opens it.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { startModel } from "./model.mjs";
import { start } from "./phone.mjs";

const env = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
if (!/^CONVEX_DEPLOYMENT=/m.test(env)) {
  process.stderr.write("No backend is configured. Run `npm run setup` first.\n");
  process.exit(1);
}
const local = /^CONVEX_DEPLOYMENT=(anonymous|local):/m.test(env);
const child = spawn(
  "npx",
  ["convex", "dev", "--start", `next dev -H 127.0.0.1 -p ${process.env.PORT ?? 3000}`],
  {
    stdio: "inherit",
    env: { ...process.env, ...(local ? { CONVEX_AGENT_MODE: "anonymous" } : {}) },
  },
);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s));
child.on("exit", (code) => process.exit(code ?? 0));
if (local) {
  start();
  await startModel();
}
