/**
 * One-command local setup: a Convex backend on this machine, a local-only signing key, and a workspace.
 * It never touches a cloud deployment and needs no account. Safe to run again.
 */
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const FILE = ".env.local";
const say = (m) => process.stdout.write(`${m}\n`);
const readEnv = () =>
  Object.fromEntries(
    (existsSync(FILE) ? readFileSync(FILE, "utf8") : "")
      .split("\n")
      .map((l) => /^([A-Z_]+)=([^#]*)/.exec(l))
      .filter(Boolean)
      .map((m) => [m[1], m[2].trim()]),
  );
const isLocal = (d) => /^(anonymous|local):/.test(d ?? "");
const refuse = (m) => {
  process.stderr.write(`${m}\n`);
  process.exit(1);
};
const convex = (args, quiet = false) => {
  const r = spawnSync("npx", ["convex", ...args], {
    encoding: "utf8",
    stdio: quiet ? "pipe" : ["ignore", "inherit", "pipe"],
    env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" },
  });
  return { ok: r.status === 0, out: r.stdout ?? "", err: r.stderr ?? "" };
};

if (process.env.CONVEX_DEPLOY_KEY) refuse("CONVEX_DEPLOY_KEY is set. Unset it: setup is local only.");
let env = readEnv();
if (env.CONVEX_DEPLOYMENT && !isLocal(env.CONVEX_DEPLOYMENT))
  refuse(`${FILE} points at a cloud deployment. Setup only configures a local one.`);

say("1/4 Starting a local Convex backend");
const init = convex(["init"], true);
if (!init.ok) refuse(init.err);
env = readEnv();
if (!isLocal(env.CONVEX_DEPLOYMENT)) refuse("Convex did not create a local deployment.");

say("2/4 Creating the local sign-in key");
if (!env.LOCAL_AUTH_PRIVATE_KEY || !env.NEXT_PUBLIC_AUTH_MODE) {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" })).toString("base64");
  const before = readFileSync(FILE, "utf8").trimEnd();
  writeFileSync(
    FILE,
    `${before}\n\n# Local sign-in. Works only in development on this machine.\nNEXT_PUBLIC_AUTH_MODE=local\nLOCAL_AUTH_PRIVATE_KEY=${pem}\n`,
    { mode: 0o600 },
  );
}
env = readEnv();
const { createPrivateKey, createPublicKey } = await import("node:crypto");
const jwk = createPublicKey(
  createPrivateKey(Buffer.from(env.LOCAL_AUTH_PRIVATE_KEY, "base64")),
).export({ format: "jwk" });
const jwks = `data:text/plain;charset=utf-8;base64,${Buffer.from(
  JSON.stringify({ keys: [{ ...jwk, kid: "local", alg: "ES256", use: "sig" }] }),
).toString("base64")}`;
for (const [k, val] of [
  ["LOCAL_AUTH_JWKS", jwks],
  ["CLERK_JWT_ISSUER_DOMAIN", "unset"],
]) {
  const r = convex(["env", "set", k, val], true);
  if (!r.ok) refuse(r.err);
}

say("3/4 Deploying functions to the local backend");
const push = convex(["dev", "--once"]);
if (!push.ok) refuse(push.err);

say("4/4 Creating the workspace");
const made = convex(
  [
    "run",
    "bootstrap:createWorkspaceWithAdmin",
    JSON.stringify({
      name: "Axon Growth Studio",
      adminSubject: "https://local.axon-growth-studio.invalid|local-operator",
      roles: ["admin", "analyst", "reviewer"],
    }),
  ],
  true,
);
if (!made.ok && !made.err.includes("Already bootstrapped")) refuse(made.err);

say("Done. Run `npm run dev`, open http://localhost:3000, then choose Load public snapshot.");
