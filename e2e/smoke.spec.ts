import { expect, test } from "@playwright/test";

for (const [label, base] of [
  ["dev server", "http://localhost:3137"],
  ["production build", "http://localhost:3138"],
] as const) {
  test(`${label}: health page renders`, async ({ page }) => {
    const response = await page.goto(`${base}/health`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("main")).toHaveText("ok");
  });
}
