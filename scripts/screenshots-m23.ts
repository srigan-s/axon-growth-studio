/**
 * M2.3 screenshots from the fixture preview (synthetic people, no sign-in, no network beyond localhost).
 * Dev server must run with GS_DEV_PREVIEW=1 on :3137. Output: docs/screenshots/v2-m23/.
 * Existing screens are re-shot with the same size and reduced motion as docs/screenshots/v2-baseline/ so
 * they can be compared file for file.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const BASE = process.env.PREVIEW_BASE ?? "http://localhost:3137";
const OUT = "docs/screenshots/v2-m23";
mkdirSync(OUT, { recursive: true });
const channel = process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);
const browser = await chromium.launch(channel ? { channel } : {});
const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

async function shoot(
  name: string,
  path: string,
  size: { width: number; height: number },
  full = false,
) {
  const page = await browser.newPage({ viewport: size, reducedMotion: "reduce" });
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForSelector("main h1");
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  await page.close();
  process.stdout.write(`wrote ${OUT}/${name}.png\n`);
}

// Existing screens, comparable to the baseline names.
await shoot("10-A1033-overview", "/dev-preview/prospects/A1033", desktop, true);
await shoot("11-A1033-research", "/dev-preview/prospects/A1033?tab=research", desktop, true);
await shoot(
  "12-A1033-opportunities",
  "/dev-preview/prospects/A1033?tab=opportunities",
  desktop,
  true,
);
await shoot("13-A1033-outreach", "/dev-preview/prospects/A1033?tab=outreach", desktop, true);
await shoot("20-A1033-overview-mobile", "/dev-preview/prospects/A1033", phone, true);
// New tab, states and controls (desktop and mobile). Interactions run on the fixture preview only.
type Size = { width: number; height: number };
async function withPage(
  name: string,
  path: string,
  size: Size,
  act: (page: import("@playwright/test").Page) => Promise<void>,
) {
  const page = await browser.newPage({ viewport: size, reducedMotion: "reduce" });
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForSelector("main h1");
  await act(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
  await page.close();
  process.stdout.write(`wrote ${OUT}/${name}.png\n`);
}
for (const [label, size] of [
  ["desktop", desktop],
  ["mobile", phone],
] as const) {
  const people = (v: string) => `/dev-preview/prospects/A1033?tab=people&people=${v}`;
  await shoot(`50-people-full-${label}`, people("full"), size, true);
  await shoot(`51-people-partial-${label}`, people("partial"), size, true);
  await shoot(`52-people-failed-${label}`, people("failed"), size, true);
  await withPage(
    `57-people-partial-search-again-${label}`,
    people("partial"),
    size,
    async (page) => {
      await page.getByRole("button", { name: /Search again/ }).click();
    },
  );
  await withPage(`53-evidence-drawer-${label}`, people("full"), size, async (page) => {
    await page.getByRole("button", { name: /view evidence for Devon Samplerton/ }).click();
    await page.getByRole("dialog").waitFor();
  });
  await withPage(`54-evidence-drawer-verified-${label}`, people("full"), size, async (page) => {
    await page.getByRole("button", { name: /view evidence for Avery Testwell/ }).click();
    await page.getByRole("dialog").waitFor();
  });
  await withPage(
    `55-shortlist-batch-${label}`,
    "/dev-preview/shortlist?batch=1",
    size,
    async (page) => {
      await page.getByRole("checkbox").nth(0).check();
      await page.getByRole("checkbox").nth(1).check();
      await page.getByRole("checkbox").nth(2).check();
    },
  );
  await withPage(
    `56-shortlist-batch-confirm-${label}`,
    "/dev-preview/shortlist?batch=1",
    size,
    async (page) => {
      await page.getByRole("checkbox").nth(0).check();
      await page.getByRole("checkbox").nth(1).check();
      await page.getByRole("button", { name: /Find decision-makers/ }).click();
    },
  );
}
await browser.close();
