import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const base = process.env.LANDING_BASE ?? "http://localhost:3137";
const output = "docs/screenshots/landing";
const sizes = [
  ["landing-1920x1080", { width: 1920, height: 1080 }],
  ["landing-1440x900", { width: 1440, height: 900 }],
  ["landing-mobile-390x844", { width: 390, height: 844 }],
] as const;

await mkdir(output, { recursive: true });
const browser = await chromium.launch();
for (const [name, viewport] of sizes) {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  await page.goto(base, { waitUntil: "networkidle" });
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: name.includes("mobile") });
  await page.close();
  process.stdout.write(`wrote ${output}/${name}.png\n`);
}
await browser.close();
