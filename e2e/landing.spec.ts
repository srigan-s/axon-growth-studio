import { expect, test } from "@playwright/test";

const DEV = process.env.LANDING_BASE ?? "http://localhost:3137";
// The offline gate runs with placeholder Clerk keys (scripts/gate.ts); Clerk's own sign-in card cannot
// load from a placeholder instance.
const PLACEHOLDER_CLERK = (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "").startsWith(
  "pk_test_ZXhhbXBsZS10ZXN0",
);

// Clerk's development middleware sends a browser with no development-browser cookie through a handshake
// on the instance's own domain, which cannot resolve with the offline gate's placeholder keys. A real
// browser gets this cookie from Clerk's script; here a placeholder stands in. It carries no session, so
// every request is still signed out and the protected-route test still proves the redirect to sign-in.
test.beforeEach(async ({ context }) => {
  await context.addCookies([
    { name: "__clerk_db_jwt", value: "offline-gate-placeholder", url: DEV },
  ]);
});

test("landing page is public and authentication actions target Overview", async ({ page }) => {
  const response = await page.goto(DEV);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Growth begins with knowing." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    /\/sign-in\?redirect_url=%2Foverview/,
  );
  await expect(page.getByRole("link", { name: /Explore Growth Studio/ })).toHaveAttribute(
    "href",
    /\/sign-in\?redirect_url=%2Foverview/,
  );
  await expect(page.locator('figure[aria-label="Illustrative product preview"]')).toBeVisible();
});

test("a protected workspace route remains protected", async ({ page }) => {
  await page.goto(`${DEV}/overview`);
  await expect(page).toHaveURL(/\/sign-in/);
});

test("sign-in uses the dark card without the development badge", async ({ page }) => {
  test.skip(
    PLACEHOLDER_CLERK,
    "Needs a real Clerk instance to render the card; covered by e2e-live/landing.spec.ts.",
  );
  await page.goto(`${DEV}/sign-in`);
  const card = page.locator(".auth-clerk-card");
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS("background-color", "rgb(20, 17, 15)");
  await expect(page.getByText("Development mode", { exact: true })).toBeHidden();
});

test.describe("landing motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("cards and copy use restrained entrance motion without hydration errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(DEV);
    const card = page.getByText("Organization profile").locator("../..");
    expect(await card.evaluate((element) => getComputedStyle(element).animationName)).toContain(
      "profile-enter",
    );
    expect(errors.filter((error) => /hydrat|did not match/i.test(error))).toEqual([]);
  });
});

test.describe("landing reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("animations are disabled", async ({ page }) => {
    await page.goto(DEV);
    const card = page.getByText("Organization profile").locator("../..");
    expect(await card.evaluate((element) => getComputedStyle(element).animationName)).toBe("none");
  });
});

test.describe("landing mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("content remains reachable without horizontal overflow", async ({ page }) => {
    await page.goto(DEV);
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Explore Growth Studio/ })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
