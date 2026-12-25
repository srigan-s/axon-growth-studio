/**
 * Block G screenshots from the fixture-backed dev preview (no sign-in, no Convex, no paid calls).
 * Usage (dev server with GS_DEV_PREVIEW=1 on :3137):  bun run scripts/screenshots-g.ts [outDir]
 * Also records console errors/warnings per page and writes them to <outDir>/console.json.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";

const BASE = process.env.PREVIEW_BASE ?? "http://localhost:3137";
const OUT = process.argv[2] ?? "docs/screenshots/g";
mkdirSync(OUT, { recursive: true });
const channel = process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);
const browser = await chromium.launch(channel ? { channel } : {});
const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };
const consoleLog: Record<string, string[]> = {};

async function shoot(
  name: string,
  path: string,
  size: { width: number; height: number },
  opts: { full?: boolean; act?: (p: Page) => Promise<void> } = {},
) {
  const page = await browser.newPage({ viewport: size });
  const msgs: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") msgs.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => msgs.push(`pageerror: ${e.message}`));
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForSelector("main h1");
  if (opts.act) await opts.act(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: opts.full ?? false });
  consoleLog[name] = msgs;
  await page.close();
  process.stdout.write(`wrote ${OUT}/${name}.png (${msgs.length} console msgs)\n`);
}

const P = "/dev-preview";
await shoot("01-overview", `${P}/overview`, desktop);
await shoot("02-prospects", `${P}/prospects`, desktop);
await shoot("03-org-overview", `${P}/prospects/A1033`, desktop);
await shoot("04-org-qualification", `${P}/prospects/A1033`, desktop, { full: true });
await shoot("05-research-workspace", `${P}/research`, desktop);
await shoot("06-org-research", `${P}/prospects/A1033?tab=research`, desktop, { full: true });
await shoot("07-evidence-inspector", `${P}/prospects/A1033?tab=research`, desktop, {
  act: async (p) => {
    await p.locator(".ev-row").first().click();
    await p.getByRole("dialog", { name: "Evidence details" }).waitFor();
  },
});
await shoot("08-opportunities", `${P}/prospects/A1033?tab=opportunities`, desktop, { full: true });
await shoot("09-shortlist", `${P}/shortlist`, desktop);
await shoot("10-outreach-inbox", `${P}/outreach`, desktop);
await shoot("11-outreach-editor", `${P}/prospects/A1033?tab=outreach`, desktop, { full: true });
await shoot("12-version-history", `${P}/prospects/A1033?tab=activity`, desktop, { full: true });
await shoot("13-discovery-brief", `${P}/prospects/A1033?tab=outreach`, desktop, { full: true });
await shoot("14-agent-activity", `${P}/activity`, desktop);
await shoot("15-execution-details", `${P}/activity`, desktop, {
  full: true,
  act: async (p) => {
    await p.evaluate(() => {
      for (const d of document.querySelectorAll(".run details"))
        (d as HTMLDetailsElement).open = true;
    });
  },
});
await shoot("16-data-sources", `${P}/sources`, desktop, { full: true });
await shoot("17a-mobile-overview", `${P}/overview`, phone, { full: true });
await shoot("17b-mobile-prospects", `${P}/prospects`, phone);
await shoot("17c-mobile-org", `${P}/prospects/A1033`, phone, { full: true });
await shoot("17d-mobile-research", `${P}/prospects/A1033?tab=research`, phone, { full: true });
await shoot("17e-mobile-outreach", `${P}/prospects/A1033?tab=outreach`, phone, { full: true });
await browser.close();
writeFileSync(`${OUT}/console.json`, `${JSON.stringify(consoleLog, null, 2)}\n`);
