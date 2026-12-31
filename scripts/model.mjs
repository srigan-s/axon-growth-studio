/**
 * Runs a small open-source AI model on this computer, for the agent that picks a demo. It is free, needs no key,
 * and nothing it reads leaves the computer. It takes about 4 GB of memory while it works, and gives that
 * back after five minutes without a question.
 *
 * `npm run model` downloads the model the first time (2.8 GB) and tells the app about it. From then on
 * `npm run dev` starts it.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const FILE = ".env.local";
const URL = "http://127.0.0.1:3220";
const FLAGS = [
  ...["-hf", "ggml-org/Qwen3.5-4B-GGUF:Q4_K_M", "--alias", "Qwen3.5-4B", "--no-mmproj"],
  ...["--host", "127.0.0.1", "--port", "3220", "--no-ui"],
  // Four questions at a time share one space, because most are short and the search is long.
  ...["-np", "4", "--kv-unified", "-c", "32768", "--cache-ram", "256"],
  ...["--sleep-idle-seconds", "300"],
];

const readEnv = () => (existsSync(FILE) ? readFileSync(FILE, "utf8") : "");
const isOn = () => /^LOCAL_MODEL_URL=/m.test(readEnv());
const answers = () =>
  fetch(`${URL}/v1/models`).then(
    () => true,
    () => false,
  );

/** For `npm run dev`. Does nothing until `npm run model` has been used, or when one is already running. */
export async function startModel() {
  if (!isOn() || (await answers())) return;
  const model = spawn("llama-server", [...FLAGS, "--offline"], { stdio: "ignore" });
  model.on("error", () =>
    process.stderr.write("The AI model can't start. Run `npm run model` to see why.\n"),
  );
  process.on("exit", () => model.kill());
}

async function main() {
  const refuse = (m) => {
    process.stderr.write(`${m}\n`);
    process.exit(1);
  };
  const say = (m) => process.stdout.write(`${m}\n`);
  if (!/^CONVEX_DEPLOYMENT=(anonymous|local):/m.test(readEnv()))
    refuse("This is for the app on this computer. Run `npm run setup` first.");
  if (spawnSync("llama-server", ["--version"]).error)
    refuse(
      "The model runs in llama.cpp. On a Mac: brew install llama.cpp. On others: https://llama.app",
    );
  const set = spawnSync("npx", ["convex", "env", "set", "LOCAL_MODEL_URL", URL], {
    encoding: "utf8",
    env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" },
  });
  if (set.status !== 0) refuse(set.stderr);
  if (!isOn())
    writeFileSync(
      FILE,
      `${readEnv().trimEnd()}\n\n# The AI model on this computer. \`npm run dev\` starts it.\nLOCAL_MODEL_URL=${URL}\n`,
      { mode: 0o600 },
    );
  if (await answers()) return say("The model is already running, and the app knows where it is.");
  say("Starting the model. The first time, this downloads 2.8 GB. Ctrl-C stops it.");
  const model = spawn("llama-server", FLAGS, { stdio: "inherit" });
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => model.kill(s));
  model.on("exit", (code) => process.exit(code ?? 0));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
