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

// Free workspace preparation through the normal shortlist control. Idempotent; spends nothing.
test.use({ storageState: AUTH_STATE });

const TO_SHORTLIST = ["Advocate Health Enterprise ACO", "Caravan Collaborative Pathways"];

test.beforeEach(async ({ page }) => {
  requireLive();
  requireAuthState();
  await page.addInitScript(() => sessionStorage.setItem("gs-intro-v2", "1"));
});

for (const name of TO_SHORTLIST) {
  test(`shortlist ${name}`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/research");
    await page
      .getByRole("link", { name: new RegExp(name) })
      .first()
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
    // The shortlist control lives on the Overview tab.
    await page
      .getByRole("navigation", { name: "Organization sections" })
      .getByRole("link", { name: "Overview", exact: true })
      .click();
    await waitForSettledPage(page);
    const add = page.getByRole("button", { name: "Add to shortlist" });
    const remove = page.getByRole("button", { name: "Remove from shortlist" });
    await expect(add.or(remove)).toBeVisible();
    if (await add.isVisible()) {
      await add.click();
      await expect(remove).toBeVisible(); // confirmed by the backend round trip
    }
    await expectNoRuntimeErrors(page, errors);
  });
}

test("the shortlist lists the four relevant accounts", async ({ page }) => {
  await page.goto("/shortlist");
  await waitForSettledPage(page);
  for (const n of ["Mercy Health ACO", "PBACO Holding", ...TO_SHORTLIST]) {
    await expect(page.getByRole("link", { name: new RegExp(n) }).first()).toBeVisible();
  }
  await shot(page, "final-shortlist");
});
