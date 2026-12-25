import { expect, test } from "@playwright/test";
import { expectNoRuntimeErrors, requireLive, shot, watchErrors } from "./helpers";

// Public surface: a fresh, signed-out browser context. Needs the app running, but no saved session.
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: "no-preference" });

test.describe("landing and protected routes (signed out)", () => {
  test.beforeEach(requireLive);

  test("the landing page renders, plays its entrance, and exposes no workspace data", async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Growth begins");
    await expect(page.getByRole("link", { name: "Explore Growth Studio" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
    await shot(page, "landing-01-entrance");
    // Entrance elements animate in; wait for the CTA to be fully opaque rather than for a fixed time.
    await expect
      .poll(() =>
        page
          .getByRole("link", { name: "Explore Growth Studio" })
          .evaluate((el) => Number(getComputedStyle(el.closest("div") ?? el).opacity)),
      )
      .toBe(1);
    await shot(page, "landing-02-settled");
    const text = ((await page.locator("body").textContent()) ?? "").toLowerCase();
    for (const forbidden of ["pbaco", "mercy health", "advocate", "a1001", "a2616", "spent $"]) {
      expect(text, `landing page must not mention ${forbidden}`).not.toContain(forbidden);
    }
    await expectNoRuntimeErrors(page, errors);
  });

  test("Explore Growth Studio and Sign in lead to authentication", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Explore Growth Studio" }).click();
    await expect(page).toHaveURL(/\/sign-in/);
    // Real Clerk instance: the dark card renders and no development badge is shown.
    const card = page.locator(".auth-clerk-card");
    await expect(card).toBeVisible();
    await expect(card).toHaveCSS("background-color", "rgb(20, 17, 15)");
    await expect(page.getByText("Development mode", { exact: true })).toBeHidden();
    await shot(page, "landing-03-sign-in");
  });

  test("protected routes and deep links require sign-in", async ({ page }) => {
    for (const path of ["/overview", "/prospects", "/research", "/outreach", "/activity"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/sign-in/);
    }
    await page.goto("/prospects/jn75yktg1mqse69z631ht9vjj18kvmy1?tab=research");
    await expect(page).toHaveURL(/\/sign-in/);
    await expect(page.getByText(/Mercy Health/)).toHaveCount(0);
  });
});
