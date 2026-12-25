import { readFileSync } from "node:fs";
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

// Read-only: copy, download and print of the existing approved PBACO brief. Sends nothing.
test.use({ storageState: AUTH_STATE, permissions: ["clipboard-read", "clipboard-write"] });

test("PBACO brief: visible text, copy, download and print are consistent", async ({ page }) => {
  requireLive();
  requireAuthState();
  await page.addInitScript(() => {
    sessionStorage.setItem("gs-intro-v2", "1");
    (window as unknown as { __printed: number }).__printed = 0;
    window.print = () => {
      (window as unknown as { __printed: number }).__printed += 1;
    };
  });
  const errors = watchErrors(page);
  await page.goto("/research");
  await page
    .getByRole("link", { name: /PBACO Holding/ })
    .first()
    .click();
  await page
    .getByRole("navigation", { name: "Organization sections" })
    .getByRole("link", { name: "Outreach", exact: true })
    .click();
  await waitForSettledPage(page);
  await expect(page.getByRole("heading", { name: /Discovery brief: PBACO Holding/ })).toBeVisible();

  await page.getByRole("button", { name: "Copy brief" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("link", { name: /Download \.md/ })
      .or(page.getByRole("button", { name: /Download \.md/ }))
      .click(),
  ]);
  const path = await download.path();
  const file = readFileSync(path, "utf8");
  // The OS clipboard may normalize line endings to CRLF; the content must otherwise be identical.
  expect(copied.replaceAll("\r\n", "\n")).toBe(file.replaceAll("\r\n", "\n"));
  expect(file).toContain("# Discovery brief: PBACO Holding, LLC");
  expect(file).toContain("Verify every claim against its source");
  // Everything the brief cites as eligible evidence is visible in the rendered brief.
  const rendered = (await page.locator("body").textContent()) ?? "";
  for (const line of ["15,000 clinicians", "PY2025", "Referral management"]) {
    expect(file).toContain(line);
    expect(rendered).toContain(line);
  }
  await page.getByRole("button", { name: /Print or save as PDF/ }).click();
  expect(await page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);
  await shot(page, "brief-pbaco");
  await expectNoRuntimeErrors(page, errors);
});
