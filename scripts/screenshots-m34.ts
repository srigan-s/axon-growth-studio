/** M3.4 screenshots (Manage network drawer) from the fixture preview. Dev server on :3137 with GS_DEV_PREVIEW=1. */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";

const BASE = process.env.PREVIEW_BASE ?? "http://localhost:3137";
const OUT = "docs/screenshots/v2-m34";
mkdirSync(OUT, { recursive: true });
const channel = process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);
const browser = await chromium.launch(channel ? { channel } : {});

async function open(page: Page, intros: string) {
  await page.goto(`${BASE}/dev-preview/prospects/A1033?tab=people&intros=${intros}`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector("#introductions");
  await page.getByRole("button", { name: /Manage network/ }).click();
  return page.getByRole("dialog", { name: "Manage network" });
}

for (const [label, size] of [
  ["desktop", { width: 1440, height: 900 }],
  ["mobile", { width: 390, height: 844 }],
] as const) {
  const page = await browser.newPage({ viewport: size, reducedMotion: "reduce" });
  const shot = async (name: string) => {
    await page.screenshot({ path: `${OUT}/${name}-${label}.png` });
    process.stdout.write(`wrote ${OUT}/${name}-${label}.png\n`);
  };
  let dlg = await open(page, "full");
  await shot("90-manage-people");
  await dlg.getByRole("tab", { name: /Connections/ }).click();
  await shot("91-manage-connections");
  dlg = await open(page, "realempty");
  await dlg.getByRole("button", { name: "Add person" }).click();
  await shot("92-add-person-form");
  await dlg.getByRole("button", { name: "Cancel" }).click();
  await dlg.getByRole("tab", { name: /Connections/ }).click();
  await shot("93-connections-empty");
  await page.close();
}
await browser.close();
