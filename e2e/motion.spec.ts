import { expect, test } from "@playwright/test";

const DEV = "http://localhost:3137";
const anim = (selector: string) => (page: import("@playwright/test").Page) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const s = getComputedStyle(el);
      return { name: s.animationName, duration: s.animationDuration };
    });

test.describe("motion (no reduced-motion preference)", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the brand introduction plays once per tab session, never blocks, and has no hydration errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${DEV}/dev-preview/overview`);
    await expect(page.locator("html")).toHaveAttribute("data-intro", "play");
    const intro = page.locator(".intro");
    expect(await intro.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    const ms = await intro.evaluate(
      (el) => Number.parseFloat(getComputedStyle(el).animationDuration) * 1000,
    );
    expect(ms).toBeGreaterThanOrEqual(2000);
    expect(ms).toBeLessThanOrEqual(2600);
    await expect(intro).toBeHidden({ timeout: 4_000 });
    // The application underneath was already interactive and rendered.
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    // A route change and a reload in the same tab do not replay it.
    await page.reload();
    await expect(page.locator(".intro")).toBeHidden();
    await expect(page.locator("html")).not.toHaveAttribute("data-intro", "play");
    expect(errors.filter((e) => /hydrat|did not match/i.test(e))).toEqual([]);
  });

  test("workspace pages fade in while the sidebar and shell stay still", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/overview`);
    await expect(page.locator(".intro")).toBeHidden({ timeout: 4_000 });
    expect(await anim(".content > *")(page)).toMatchObject({ name: "page-in", duration: "0.16s" });
    for (const sel of [".sidebar", ".shell", ".main-col", ".content"]) {
      expect((await anim(sel)(page)).name).toBe("none");
    }
  });

  test("organization header and tabs stay still while the section below enters", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033?tab=research`);
    await expect(page.locator(".intro")).toBeHidden({ timeout: 4_000 });
    expect((await anim(".content > article > header")(page)).name).toBe("none");
    expect((await anim(".content > article > .tabs")(page)).name).toBe("none");
    const section = page.locator(".content > article > :not(header, .tabs)").first();
    expect(await section.evaluate((el) => getComputedStyle(el).animationName)).toBe("page-in");
  });

  test("score rings and meters animate to their real values and unknown is never drawn", async ({
    page,
  }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033`);
    await expect(page.locator(".intro")).toBeHidden({ timeout: 4_000 });
    const arc = page.locator(".ring circle[data-arc]").first();
    expect(await arc.evaluate((el) => getComputedStyle(el).animationName)).toBe("arc-in");
    await page.waitForTimeout(700);
    const label = await page.locator(".ring svg").first().getAttribute("aria-label");
    const value = Number(/(\d+) of 100/.exec(label ?? "")?.[1]);
    const dash = await arc.evaluate((el) => (el as SVGElement).style.strokeDasharray);
    const filled = Number.parseFloat(dash.split(" ")[0] ?? "0");
    expect(filled / (2 * Math.PI * 52)).toBeCloseTo(value / 100, 2);
    // Meters settle at the width their accessible value states.
    const meter = page.locator(".meter[aria-label*=' of ']").first();
    const m = /: (\d+) of (\d+)/.exec((await meter.getAttribute("aria-label")) ?? "");
    const w = await meter.locator("span").evaluate((el) => (el as HTMLElement).style.width);
    expect(Number.parseFloat(w)).toBeCloseTo((Number(m?.[1]) / Number(m?.[2])) * 100, 1);
    // An unknown value has no arc and no filled meter.
    await page.goto(`${DEV}/dev-preview/prospects`);
    const unknown = page.locator(".meter-unknown > span").first();
    if (await unknown.count()) {
      expect(await unknown.evaluate((el) => (el as HTMLElement).style.width)).toBe("0%");
    }
  });
});

test.describe("motion (reduced-motion preference)", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing animates: no intro, no page entrance, no data animation", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/prospects/A1033`);
    await expect(page.locator(".intro")).toBeHidden();
    expect((await anim(".content > *")(page)).name).toBe("none");
    expect(
      await page
        .locator(".ring circle[data-arc]")
        .first()
        .evaluate((el) => getComputedStyle(el).animationName),
    ).toBe("none");
    expect((await anim(".meter > span")(page)).name).toBe("none");
  });
});

test.describe("motion on mobile", () => {
  test.use({ reducedMotion: "no-preference", viewport: { width: 390, height: 844 } });

  test("page entrance causes no horizontal overflow", async ({ page }) => {
    await page.goto(`${DEV}/dev-preview/overview`);
    await expect(page.locator(".intro")).toBeHidden({ timeout: 4_000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
