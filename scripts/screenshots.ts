/**
 * Captures UI screenshots from the fixture-backed dev preview (real CMS roster records, no sign-in).
 * Usage (dev server must run with GS_DEV_PREVIEW=1 on :3137):  bun run scripts/screenshots.ts
 */
import { chromium } from "@playwright/test";

const BASE = process.env.PREVIEW_BASE ?? "http://localhost:3137";
const OUT = "docs/screenshots";
const channel = process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);

const browser = await chromium.launch(channel ? { channel } : {});
async function shoot(
  name: string,
  path: string,
  size: { width: number; height: number },
  full = false,
) {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForSelector("main h1");
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  await page.close();
  process.stdout.write(`wrote ${OUT}/${name}.png\n`);
}
const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

await shoot("01-directory", "/dev-preview/prospects", desktop);
await shoot(
  "02-directory-filtered",
  "/dev-preview/prospects?evidence=py2024&vbc=differentiated&scale=75",
  desktop,
);
await shoot("03-organization-detail-A1001", "/dev-preview/prospects/A1001", desktop, true);
await shoot("04-organization-detail-A2811", "/dev-preview/prospects/A2811", desktop, true);
await shoot("05-detail-aip-conflict-A5453", "/dev-preview/prospects/A5453", desktop, true);
await shoot("06-detail-no-py2024-A5554", "/dev-preview/prospects/A5554", desktop, true);
await shoot("07-data-sources", "/dev-preview/sources", desktop, true);
await shoot("08-directory-mobile", "/dev-preview/prospects", phone);
await shoot("09-detail-mobile", "/dev-preview/prospects/A2811", phone, true);
// Blocks C-E: recorded live research and outreach (real API output, replayed read-only).
await shoot("10-stage-journey-A1033", "/dev-preview/prospects/A1033", desktop);
await shoot("11-research-A1033", "/dev-preview/prospects/A1033?tab=research", desktop, true);
await shoot("12-outreach-brief-A1033", "/dev-preview/prospects/A1033?tab=outreach", desktop, true);
await shoot("13-research-A2542", "/dev-preview/prospects/A2542?tab=research", desktop, true);
await shoot("14-research-A4641", "/dev-preview/prospects/A4641?tab=research", desktop, true);
await shoot("15-research-empty-A2811", "/dev-preview/prospects/A2811?tab=research", desktop);
await shoot("16-research-mobile-A1033", "/dev-preview/prospects/A1033?tab=research", phone, true);
// Block F
await shoot("20-overview", "/dev-preview/overview", desktop, true);
await shoot("21-research-A4641-v2", "/dev-preview/prospects/A4641?tab=research", desktop, true);
await shoot(
  "22-opportunities-A1033",
  "/dev-preview/prospects/A1033?tab=opportunities",
  desktop,
  true,
);
await shoot("23-activity-A1033", "/dev-preview/prospects/A1033?tab=activity", desktop, true);
await shoot("24-brief-report-A1033", "/dev-preview/prospects/A1033?tab=outreach", desktop, true);
await shoot("25-agent-activity", "/dev-preview/activity", desktop, true);
await shoot("26-directory-guidance", "/dev-preview/prospects", desktop);
await shoot("27-overview-mobile", "/dev-preview/overview", phone, true);
await shoot(
  "28-opportunities-mobile-A1033",
  "/dev-preview/prospects/A1033?tab=opportunities",
  phone,
  true,
);
await shoot("29-brief-mobile-A1033", "/dev-preview/prospects/A1033?tab=outreach", phone, true);
await browser.close();
