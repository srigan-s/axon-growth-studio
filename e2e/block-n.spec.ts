import { expect, test } from "@playwright/test";

const DEV = "http://localhost:3137";

test("organization tabs read as a numbered journey with Activity set apart", async ({ page }) => {
  await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=research`);
  const nav = page.getByRole("navigation", { name: "Organization sections" });
  const marker = (name: string) =>
    nav
      .getByText(name, { exact: true })
      .evaluate((el) => getComputedStyle(el, "::before").content.replaceAll('"', ""));
  // The four stages carry the CSS stage counter (rendered 1 to 4 in order); Activity has none.
  for (const name of ["Overview", "Research", "Opportunities", "Outreach"]) {
    expect(await marker(name)).toBe("counter(stage)");
  }
  expect(await marker("Activity")).toMatch(/^(none|normal)$/);
  // The active stage uses the accent; others do not.
  const bg = (name: string) =>
    nav
      .getByText(name, { exact: true })
      .evaluate((el) => getComputedStyle(el, "::before").backgroundColor);
  const accent = await page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.color = "var(--accent)";
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });
  expect(await bg("Research")).toBe(accent);
  expect(await bg("Outreach")).not.toBe(accent);
  // Every stage stays a normal link with its existing deep link, and none is marked complete.
  for (const [name, tab] of [
    ["Overview", null],
    ["Opportunities", "opportunities"],
    ["Outreach", "outreach"],
    ["Activity", "activity"],
  ] as const) {
    const href = await nav.getByRole("link", { name, exact: true }).getAttribute("href");
    expect(href).toMatch(tab ? new RegExp(`tab=${tab}$`) : /A1033$/);
  }
  await expect(nav.getByText(/complete|done|%/i)).toHaveCount(0);
  await nav.getByRole("link", { name: "Outreach", exact: true }).click();
  await expect(page).toHaveURL(/tab=outreach/);
});

test("Top opportunities spans the full width below both dashboard columns as one column", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${DEV}/dev-preview/overview`);
  const grid = (await page.locator(".ov-main-grid").boundingBox()) as NonNullable<
    Awaited<ReturnType<ReturnType<typeof page.locator>["boundingBox"]>>
  >;
  const opps = (await page.locator("#opps").boundingBox()) as typeof grid;
  expect(opps.y).toBeGreaterThanOrEqual(grid.y + grid.height - 1);
  expect(Math.abs(opps.x - grid.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(opps.width - grid.width)).toBeLessThanOrEqual(1);
  const xs = await page
    .locator("#opps .qrow")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  expect(xs.length).toBeGreaterThan(0);
  expect(new Set(xs).size).toBe(1);
  const ys = await page
    .locator("#opps .qrow")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(ys).size).toBe(ys.length);
  // The panel is no longer inside either column.
  await expect(page.locator(".ov-main-grid #opps")).toHaveCount(0);
});

test("Overview stays within the viewport on mobile with the opportunities list", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${DEV}/dev-preview/overview`);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.locator("#opps")).toBeVisible();
});

test("shortlist and the primary action are Overview only; other tabs carry just Next", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${DEV}/dev-preview/prospects/A1033`);
  const row = page.locator(".org-actions-row");
  await expect(row.locator("a, button").last()).toHaveText(/Next: Research/);
  await expect(row.getByRole("button", { name: /shortlist/i })).toBeVisible();
  const first = (await row.locator("a, button").first().boundingBox()) as { x: number };
  const last = (await row.locator("a, button").last().boundingBox()) as { x: number };
  expect(first.x).toBeLessThan(last.x);
  for (const [tab, next] of [
    ["?tab=research", "Opportunities"],
    ["?tab=opportunities", "Outreach"],
  ] as const) {
    await page.goto(`${DEV}/dev-preview/prospects/A1033${tab}`);
    await expect(page.locator(".org-toolbar a, .org-toolbar button")).toHaveText(
      new RegExp(`Next: ${next}`),
    );
    await expect(page.getByRole("button", { name: /shortlist/i })).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /Draft outreach|Open outreach|Research this account/ }),
    ).toHaveCount(0);
  }
  for (const tab of ["?tab=outreach", "?tab=activity"]) {
    await page.goto(`${DEV}/dev-preview/prospects/A1033${tab}`);
    await expect(page.getByText(/^Next:/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /shortlist/i })).toHaveCount(0);
  }
});

test("page actions sit under the tab bar, right-aligned; on Overview level with Account context", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const tabs = page.getByRole("navigation", { name: "Organization sections" });
  const content = page.locator(".content");
  for (const tab of ["", "?tab=research"]) {
    await page.goto(`${DEV}/dev-preview/prospects/A1033${tab}`);
    const t = (await tabs.boundingBox()) as { y: number; height: number };
    const next = (await page.getByText(/^Next:/).boundingBox()) as {
      y: number;
      x: number;
      width: number;
    };
    const c = (await content.boundingBox()) as { x: number; width: number };
    expect(next.y).toBeGreaterThan(t.y + t.height - 1);
    expect(next.x + next.width).toBeGreaterThan(c.x + c.width - 80);
  }
  await page.goto(`${DEV}/dev-preview/prospects/A1033`);
  const h = (await page.locator("#ctx-h").boundingBox()) as { y: number; height: number };
  const r = (await page.locator(".org-actions-row").boundingBox()) as { y: number; height: number };
  expect(Math.abs(h.y + h.height / 2 - (r.y + r.height / 2))).toBeLessThan(12);
});

test("Top opportunities describes the actual evidence state, not 'hypothesis only'", async ({
  page,
}) => {
  await page.goto(`${DEV}/dev-preview/overview`);
  const panel = page.locator("#opps");
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/hypothesis only/i)).toHaveCount(0);
  await expect(
    panel.getByText(/No verified capability evidence|with verified evidence/).first(),
  ).toBeVisible();
});
