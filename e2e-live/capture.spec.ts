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

// Read-only capture of every researched organization's tabs for the evidence pack.
test.use({ storageState: AUTH_STATE });
const ORGS = [
  ["PBACO Holding", "a1001"],
  ["Advocate Health Enterprise ACO", "a1033"],
  ["Caravan Collaborative Pathways", "a4604"],
  ["Mass General Brigham", "a4641"],
  ["Baylor Scott & White", "a2542"],
  ["Mercy Health ACO", "a2616"],
] as const;

test.beforeEach(async ({ page }) => {
  requireLive();
  requireAuthState();
  await page.addInitScript(() => sessionStorage.setItem("gs-intro-v2", "1"));
});

for (const [name, key] of ORGS) {
  test(`capture ${name}`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/research");
    await page
      .getByRole("link", { name: new RegExp(name) })
      .first()
      .click();
    const tabs = page.getByRole("navigation", { name: "Organization sections" });
    const text: Record<string, string> = {};
    for (const tab of ["Overview", "Research", "Opportunities", "Outreach", "Activity"]) {
      await tabs.getByRole("link", { name: tab, exact: true }).click();
      await expect(tabs.getByText(tab, { exact: true })).toHaveAttribute("aria-current", "page");
      await waitForSettledPage(page);
      text[tab] = (await page.locator(".content").textContent()) ?? "";
      await shot(page, `final-${key}-${tab.toLowerCase()}`);
    }
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(`${SHOTS}/final-${key}.json`, JSON.stringify(text, null, 1));
    await expectNoRuntimeErrors(page, errors);
  });
}

test("final workspace pages", async ({ page }) => {
  const errors = watchErrors(page);
  for (const [path, name] of [
    ["/overview", "overview"],
    ["/discovery", "discovery"],
    ["/prospects", "prospects"],
    ["/shortlist", "shortlist"],
    ["/research", "research"],
    ["/outreach", "outreach"],
    ["/sources", "sources"],
    ["/activity", "activity"],
  ] as const) {
    await page.goto(path);
    // A full page load shows "Signing you in…" while Clerk hands its token to Convex: wait for the page.
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    await waitForSettledPage(page);
    if (path === "/prospects")
      await expect(page.getByText("Loading…", { exact: true })).toHaveCount(0, { timeout: 30_000 });
    if (path === "/activity")
      await expect(page.getByText("Current status unavailable")).toHaveCount(0, {
        timeout: 15_000,
      });
    await shot(page, `final-page-${name}`);
  }
  await expectNoRuntimeErrors(page, errors);
});
