import { expect, test } from "@playwright/test";
import {
  AUTH_STATE,
  claimPaidOperation,
  expectNoRuntimeErrors,
  readLedger,
  requireAuthState,
  requirePaid,
  shot,
  waitForSettledPage,
  watchErrors,
} from "./helpers";

/**
 * PAID operations. Skipped unless GS_LIVE=1 and GS_LIVE_PAID=1. Each operation is recorded in a local
 * ledger BEFORE it starts and refuses to run twice, and nothing here retries. The org under test is
 * Mercy Health ACO (A2616) unless GS_LIVE_ORG overrides it. Research is bounded by the app's own
 * $0.97 reservation, $5 total limit and run allowance; this file does not change any limit.
 */
const ORG = process.env.GS_LIVE_ORG ?? "Mercy Health ACO";
const KEY = (op: string) => `${op}:${ORG}`;
test.use({ storageState: AUTH_STATE });
test.describe.configure({ mode: "serial" });

test.beforeEach(() => {
  requirePaid();
  requireAuthState();
});

async function openOrg(page: import("@playwright/test").Page, tab: string) {
  await page.goto("/shortlist");
  await page
    .getByRole("link", { name: new RegExp(ORG) })
    .first()
    .click();
  const tabs = page.getByRole("navigation", { name: "Organization sections" });
  await tabs.getByRole("link", { name: tab, exact: true }).click();
  await waitForSettledPage(page);
  return tabs;
}

test("research: confirmation, reservation messaging, one run, settled outcome", async ({
  page,
}) => {
  const errors = watchErrors(page);
  expect(
    readLedger()[KEY("research")],
    "already run: refusing a duplicate paid run",
  ).toBeUndefined();
  await openOrg(page, "Research");
  // Persisted-state guard: only an account with no prior research is run from this test.
  await expect(page.getByText("No research yet")).toBeVisible();
  await shot(page, "research-01-before");

  await page.getByRole("button", { name: "Run research" }).click();
  await expect(page.getByText(/paid.*API call/i)).toBeVisible();
  await expect(page.getByText(/reserves up to \$0\.97/)).toBeVisible();
  await shot(page, "research-02-confirmation");

  claimPaidOperation(KEY("research"), "Confirm and run clicked");
  await page.getByRole("button", { name: "Confirm and run" }).click();
  await expect(page.getByText("Research is running")).toBeVisible();
  // Duplicate-run protection: the run button is not offered while a run is in progress.
  await expect(page.getByRole("button", { name: "Run research" })).toHaveCount(0);
  await shot(page, "research-03-running");

  await expect(page.getByText("Research is running")).toHaveCount(0, { timeout: 150_000 });
  await waitForSettledPage(page);
  await expect(page.getByText("No research yet")).toHaveCount(0);
  await shot(page, "research-04-settled");
  await expectNoRuntimeErrors(page, errors);

  await page.goto("/activity");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Agent activity/);
  await expect(page.getByText(new RegExp(ORG)).first()).toBeVisible();
  await shot(page, "research-05-agent-activity");
});

test("outreach: one generation, edit makes approval stale, re-approve (new draft only)", async ({
  page,
}) => {
  test.skip(
    process.env.GS_LIVE_PAID_OUTREACH !== "1",
    "Set GS_LIVE_PAID_OUTREACH=1 for the paid draft.",
  );
  const errors = watchErrors(page);
  expect(
    readLedger()[KEY("research")],
    "research must have been run by this suite first",
  ).toBeDefined();
  expect(
    readLedger()[KEY("outreach")],
    "draft already generated: refusing a duplicate",
  ).toBeUndefined();
  await openOrg(page, "Outreach");
  // Drafts are written only from eligible evidence: with none, generation makes no model call and
  // produces no draft, so a paid-draft demonstration is not possible for this account.
  test.skip(
    (await page.getByText(/None of the \d+ facts in the latest run qualifies/).count()) > 0,
    "No eligible evidence for this account: the draft step is correctly unavailable.",
  );
  await expect(page.getByRole("button", { name: /Generate draft \(paid/ })).toBeVisible();
  claimPaidOperation(KEY("outreach"), "Generate draft clicked");
  await page.getByRole("button", { name: /Generate draft \(paid/ }).click();
  await expect(page.getByRole("button", { name: "Edit draft" })).toBeVisible({ timeout: 90_000 });
  await shot(page, "outreach-01-draft");

  await page.getByRole("button", { name: "Approve draft" }).click();
  await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();
  await shot(page, "outreach-02-approved");

  // Substantive, evidence-safe edit of the draft this test just created.
  await page.getByRole("button", { name: "Edit draft" }).click();
  const body = page.getByLabel("Body");
  await body.fill(
    `${await body.inputValue()}\n\nI would value a short conversation to learn how your team approaches this today; I am not assuming any particular need.`,
  );
  await page.getByRole("button", { name: "Save as new version" }).click();
  await expect(page.getByText(/Earlier approval|stale|re-?approval/i).first()).toBeVisible();
  await shot(page, "outreach-03-stale-after-edit");

  await page.getByRole("button", { name: "Approve draft" }).click();
  await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();
  await shot(page, "outreach-04-reapproved");
  await expectNoRuntimeErrors(page, errors);
});
