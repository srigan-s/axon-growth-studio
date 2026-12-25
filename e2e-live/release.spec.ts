import { expect, test } from "@playwright/test";
import {
  AUTH_STATE,
  expectNoRuntimeErrors,
  requireAuthState,
  requireLive,
  shot,
  waitForSettledPage,
  watchErrors,
} from "./helpers";

// Read-only checks of the two final corrections. Starts nothing and spends nothing.
test.use({ storageState: AUTH_STATE });

test.beforeEach(async ({ page }) => {
  requireLive();
  requireAuthState();
  await page.addInitScript(() => sessionStorage.setItem("gs-intro-v2", "1"));
});

test("Overview: Top opportunities states the actual evidence, not 'hypothesis only'", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto("/overview");
  const panel = page.locator("#opps");
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/No verified capability evidence/).first()).toBeVisible();
  await expect(panel.getByText(/hypothesis only/i)).toHaveCount(0);
  await shot(page, "release-overview-opportunities");
  await expectNoRuntimeErrors(page, errors);
});

test("Outreach: generation is blocked with an explanation when no evidence is eligible (Mercy)", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto("/shortlist");
  await page
    .getByRole("link", { name: /Mercy Health ACO/ })
    .first()
    .click();
  await page
    .getByRole("navigation", { name: "Organization sections" })
    .getByRole("link", { name: "Outreach", exact: true })
    .click();
  await waitForSettledPage(page);
  const generate = page.getByRole("button", { name: /Generate draft/ });
  await expect(generate).toBeDisabled();
  await expect(
    page.getByText("Verified supporting evidence is required before generating outreach."),
  ).toBeVisible();
  await shot(page, "release-mercy-outreach-blocked");
  await expectNoRuntimeErrors(page, errors);
});

test("Outreach: generation stays available where eligible evidence exists (PBACO)", async ({
  page,
}) => {
  await page.goto("/shortlist");
  await page
    .getByRole("link", { name: /PBACO Holding/ })
    .first()
    .click();
  await page
    .getByRole("navigation", { name: "Organization sections" })
    .getByRole("link", { name: "Outreach", exact: true })
    .click();
  await waitForSettledPage(page);
  // Not clicked: it would be a paid call. Only its availability is checked.
  await expect(page.getByRole("button", { name: /Regenerate with the model/ })).toBeEnabled();
  await expect(page.getByText(/Verified supporting evidence is required/)).toHaveCount(0);
});
