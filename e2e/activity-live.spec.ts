import { expect, test } from "@playwright/test";

const DEV = "http://localhost:3137";

// Regression: the signed-in Agent activity page rendered the error boundary with "Too many
// re-renders" because the request object given to useQueries was rebuilt on every render. The harness
// route renders the real component and hooks against a backend-less Convex client with approved
// organizations present, which is the state that triggers the loop.
test("Agent activity with approved organizations does not loop or hit the error boundary", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(`${DEV}/dev-preview/activity-live`);
  await expect(page.getByRole("heading", { name: "Agent activity" })).toBeVisible();
  await page.waitForTimeout(1_500);
  await expect(page.getByRole("heading", { name: "Agent activity" })).toBeVisible();
  await expect(page.getByText("This page could not be loaded")).toHaveCount(0);
  expect(errors.filter((e) => /too many re-renders/i.test(e))).toEqual([]);
});
