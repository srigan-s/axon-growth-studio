/** M3.3 screenshots (delete confirmation) from the fixture preview. Dev server on :3137 with GS_DEV_PREVIEW=1. */
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const BASE = process.env.PREVIEW_BASE ?? "http://localhost:3137";
const OUT = "docs/screenshots/v2-m33";
mkdirSync(OUT, { recursive: true });
const channel = process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);
const browser = await chromium.launch(channel ? { channel } : {});
for (const [label, size] of [
  ["desktop", { width: 1440, height: 900 }],
  ["mobile", { width: 390, height: 844 }],
] as const) {
  const page = await browser.newPage({ viewport: size, reducedMotion: "reduce" });
  await page.goto(`${BASE}/dev-preview/prospects/A1033?tab=people&confirm=delete`, {
    waitUntil: "networkidle",
  });
  await page.getByRole("dialog").waitFor();
  await page.getByLabel("I understand this cannot be undone.").check();
  await page.screenshot({ path: `${OUT}/80-delete-confirmation-${label}.png` });
  await page.close();
  process.stdout.write(`wrote ${OUT}/80-delete-confirmation-${label}.png\n`);
}
await browser.close();
