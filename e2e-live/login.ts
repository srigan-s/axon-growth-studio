/**
 * User-assisted sign-in. Opens a visible browser at the app's sign-in page; sign in by hand (the
 * existing Clerk flow, including any second factor). Once the workspace Overview loads, the session
 * is saved to .auth/state.json (git-ignored) for the live suite. Nothing is typed or read for you.
 *
 *   bun run e2e:live:login
 */
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const base = process.env.GS_LIVE_URL ?? "http://localhost:3000";
const channel = process.env.PW_CHANNEL;

mkdirSync(".auth", { recursive: true });
const browser = await chromium.launch({ headless: false, ...(channel ? { channel } : {}) });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
await page.goto(`${base}/sign-in?redirect_url=%2Foverview`);
process.stdout.write(
  `${"Sign in in the browser window. Waiting up to 10 minutes for the Overview page..."}\n`,
);
await page.waitForURL("**/overview", { timeout: 600_000 });
await page.getByRole("heading", { name: "Overview", level: 1 }).waitFor({ timeout: 60_000 });
await context.storageState({ path: ".auth/state.json" });
process.stdout.write(`${"Session saved to .auth/state.json"}\n`);
await browser.close();
