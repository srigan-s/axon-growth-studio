import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, type Page, test } from "@playwright/test";

export const AUTH_STATE = ".auth/state.json";
export const SHOTS = "e2e-live/artifacts/screens";
const LEDGER = ".auth/live-ledger.json";

export const liveEnabled = process.env.GS_LIVE === "1";
export const paidEnabled = liveEnabled && process.env.GS_LIVE_PAID === "1";

export function requireLive() {
  test.skip(!liveEnabled, "Set GS_LIVE=1 to run the live authenticated suite.");
}
export function requireAuthState() {
  test.skip(!existsSync(AUTH_STATE), "No saved session: run `bun run e2e:live:login` first.");
}
export function requirePaid() {
  test.skip(!paidEnabled, "Paid operations need GS_LIVE=1 and GS_LIVE_PAID=1.");
}

export async function shot(page: Page, name: string) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

/** Records a paid operation before it starts, so a rerun refuses to repeat it. Local file only. */
type Ledger = Record<string, { at: string; note: string }>;
export function readLedger(): Ledger {
  return existsSync(LEDGER) ? (JSON.parse(readFileSync(LEDGER, "utf8")) as Ledger) : {};
}
export function claimPaidOperation(key: string, note: string) {
  const ledger = readLedger();
  if (ledger[key]) {
    throw new Error(
      `Paid operation "${key}" was already started at ${ledger[key].at}. Refusing to repeat it.`,
    );
  }
  mkdirSync(dirname(LEDGER), { recursive: true });
  writeFileSync(
    LEDGER,
    JSON.stringify({ ...ledger, [key]: { at: new Date().toISOString(), note } }, null, 2),
  );
}

/** Collects runtime errors so a test can assert there were none. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

export async function expectNoRuntimeErrors(page: Page, errors: string[]) {
  await expect(page.getByText("This page could not be loaded")).toHaveCount(0);
  // Browser extensions (for example Grammarly) add attributes that React reports; that is not an app error.
  const real = errors.filter(
    (e) => !/data-gr-|grammarly|Failed to load resource.*(clerk|favicon)/i.test(e),
  );
  expect(real, real.join("\n")).toEqual([]);
}

export async function waitForSettledPage(page: Page) {
  await expect(page.getByText("Signing you in…")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole("status").filter({ hasText: /^Loading/ })).toHaveCount(0, {
    timeout: 30_000,
  });
}
