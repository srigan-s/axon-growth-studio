import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  AUTH_STATE,
  expectNoRuntimeErrors,
  requireAuthState,
  requireLive,
  SHOTS,
  shot,
  waitForSettledPage,
  watchErrors,
} from "./helpers";

// Read-only walk of the authenticated workspace. Starts nothing, spends nothing.
test.use({ storageState: AUTH_STATE });

test.describe("authenticated workspace (read-only)", () => {
  test.beforeEach(async ({ page }) => {
    requireLive();
    requireAuthState();
    // Mark the introduction as already seen in this tab session so page screenshots are not covered by
    // it. The introduction itself is verified in its own test, which does not do this.
    await page.addInitScript(() => sessionStorage.setItem("gs-intro-v2", "1"));
  });

  test("workspace introduction plays on first sign-in view and lands on Overview", async ({
    browser,
  }) => {
    // A new context has empty sessionStorage, which is what a new tab session looks like.
    const context = await browser.newContext({
      storageState: AUTH_STATE,
      viewport: { width: 1920, height: 1080 },
      reducedMotion: "no-preference",
    });
    const page = await context.newPage();
    const errors = watchErrors(page);
    await page.goto("/overview");
    await expect(page.locator("html")).toHaveAttribute("data-intro", "play");
    await expect(page.locator(".intro")).toBeVisible();
    await shot(page, "intro-01-start");
    await expect(page.locator(".intro")).toBeHidden({ timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
    await shot(page, "intro-02-overview");
    // Once per tab session: a second navigation does not replay it.
    await page.goto("/shortlist");
    await expect(page.locator("html")).not.toHaveAttribute("data-intro", "play");
    await expectNoRuntimeErrors(page, errors);
    await context.close();
  });

  const pages: [string, string, RegExp][] = [
    ["/overview", "overview", /Overview/],
    ["/discovery", "discovery", /Accounts/],
    ["/prospects", "all-prospects", /Prospects|Accounts/],
    ["/shortlist", "shortlist", /Shortlist/],
    ["/research", "research", /Research/],
    ["/outreach", "outreach", /Outreach/],
    ["/sources", "data-sources", /Data sources|Sources/],
    ["/activity", "agent-activity", /Agent activity/],
  ];
  for (const [path, name, heading] of pages) {
    test(`${path} renders with real content and no runtime errors`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await waitForSettledPage(page);
      // Let the page-entrance animation finish without a timer: wait for the content to be opaque.
      await expect
        .poll(() =>
          page
            .locator(".content > *")
            .first()
            .evaluate((el) => getComputedStyle(el).opacity),
        )
        .toBe("1");
      if (path === "/activity") {
        // Approval badges resolve from per-organization queries after the first paint.
        await expect(page.getByText("Current status unavailable")).toHaveCount(0, {
          timeout: 15_000,
        });
      }
      await shot(page, `page-${name}`);
      await expectNoRuntimeErrors(page, errors);
    });
  }

  test("organization pages open from Shortlist and each tab renders", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/shortlist");
    await page
      .getByRole("link", { name: /Mercy Health ACO/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Mercy Health");
    const tabs = page.getByRole("navigation", { name: "Organization sections" });
    const baseline: Record<string, string> = {};
    for (const tab of ["Overview", "Research", "Opportunities", "Outreach", "Activity"]) {
      const link = tabs.getByRole("link", { name: tab, exact: true });
      if ((await link.count()) > 0) await link.click();
      await expect(tabs.getByText(tab, { exact: true })).toHaveAttribute("aria-current", "page");
      await waitForSettledPage(page);
      await shot(page, `org-mercy-${tab.toLowerCase()}`);
      baseline[tab] = ((await page.locator(".content").textContent()) ?? "").slice(0, 4000);
    }
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(`${SHOTS}/mercy-baseline.txt`, JSON.stringify(baseline, null, 2));
    await expectNoRuntimeErrors(page, errors);
  });
});
