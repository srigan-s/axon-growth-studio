/**
 * M3.2 screenshots from the fixture preview (labelled synthetic scenario, no sign-in). Dev server must run
 * with GS_DEV_PREVIEW=1 on :3137. Output: docs/screenshots/v2-m32/.
 */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";

const BASE = process.env.PREVIEW_BASE ?? "http://localhost:3137";
const OUT = "docs/screenshots/v2-m32";
mkdirSync(OUT, { recursive: true });
const channel = process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);
const browser = await chromium.launch(channel ? { channel } : {});
const sizes = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

async function shot(
  name: string,
  intros: string,
  size: (typeof sizes)[keyof typeof sizes],
  mode: "section" | "viewport",
  act?: (p: Page) => Promise<void>,
) {
  const page = await browser.newPage({ viewport: size, reducedMotion: "reduce" });
  await page.goto(`${BASE}/dev-preview/prospects/A1033?tab=people&intros=${intros}`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector("#introductions");
  if (act) await act(page);
  if (mode === "section")
    await page.locator("#introductions").screenshot({ path: `${OUT}/${name}.png` });
  else await page.screenshot({ path: `${OUT}/${name}.png` });
  await page.close();
  process.stdout.write(`wrote ${OUT}/${name}.png\n`);
}

for (const [label, size] of Object.entries(sizes) as [string, (typeof sizes)["desktop"]][]) {
  await shot(`60-people-full-${label}`, "full", size, "viewport", async (p) => {
    await p.locator("#introductions").scrollIntoViewIfNeeded();
  });
  await shot(`61-introductions-${label}`, "full", size, "section");
  await shot(`62-evidence-drawer-${label}`, "full", size, "viewport", async (p) => {
    await p
      .getByRole("button", { name: /View evidence: Jordan Fixturewell via Pat Intermediate/ })
      .click();
    await p.getByRole("dialog").waitFor();
  });
  await shot(`63-evidence-drawer-potential-${label}`, "full", size, "viewport", async (p) => {
    await p.getByRole("button", { name: /via Lee Associate/ }).click();
    await p.getByRole("dialog").waitFor();
  });
  await shot(`64-state-empty-network-${label}`, "empty", size, "section");
  await shot(`65-state-no-path-${label}`, "nopaths", size, "section");
  await shot(`66-state-truncated-${label}`, "truncated", size, "section");
  await shot(`67-state-stale-${label}`, "stale", size, "section");
  await shot(`68-real-empty-controls-${label}`, "realempty", size, "section");
  await shot(`69-add-connection-${label}`, "realempty", size, "viewport", async (p) => {
    await p.getByRole("button", { name: "Add connection" }).click();
    await p.getByRole("dialog").waitFor();
  });
  await shot(`70-members-drawer-${label}`, "realempty", size, "viewport", async (p) => {
    await p.getByRole("button", { name: /Beacon members/ }).click();
    await p.getByRole("dialog").waitFor();
  });
}
await browser.close();
