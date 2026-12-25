import { defineConfig, devices } from "@playwright/test";

/**
 * Two servers:
 *  - dev (port 3137): `next dev` with GS_DEV_PREVIEW=1, exercising the fixture-backed preview.
 *  - prod (port 3138): `next start` of the production build, also given GS_DEV_PREVIEW=1, to prove the
 *    preview is unavailable in production builds even when the flag is set.
 * PW_CHANNEL selects an installed browser (for example msedge); CI uses Playwright's own Chromium.
 */
const channel = process.env.PW_CHANNEL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  // The dev server compiles routes on first hit; many parallel workers on a cold server time out.
  workers: 2,
  timeout: 60_000,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    // Motion is verified explicitly in e2e/motion.spec.ts; every other test sees the final state.
    reducedMotion: "reduce",
    ...(channel ? { channel } : {}),
  },
  webServer: [
    {
      command: "bun run dev -- --port 3137",
      // Warm up the compile of the preview route before tests start.
      url: "http://localhost:3137/dev-preview/prospects",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { GS_DEV_PREVIEW: "1" },
    },
    {
      command: "bun run start -- --port 3138",
      url: "http://localhost:3138/health",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { GS_DEV_PREVIEW: "1" },
    },
  ],
});
