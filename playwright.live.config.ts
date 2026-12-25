import { defineConfig, devices } from "@playwright/test";

/**
 * Live, authenticated workflow validation against the user's own running app and local Convex
 * deployment. Deliberately separate from playwright.config.ts: it is never part of `bun run e2e` or CI.
 *
 *   GS_LIVE=1             required to run anything
 *   GS_LIVE_PAID=1        additionally required for the paid research and outreach steps
 *   GS_LIVE_URL           app origin (default http://localhost:3000); the app must already be running
 *   PW_CHANNEL            installed browser, for example msedge
 *
 * Authentication: run `bun run e2e:live:login` once and sign in by hand. The session is saved to
 * .auth/ (git-ignored). No credentials are read, stored or typed by this suite.
 */
const channel = process.env.PW_CHANNEL;

export default defineConfig({
  testDir: "./e2e-live",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0, // never retry: a retry could repeat a paid operation
  timeout: 180_000,
  reporter: [["list"]],
  outputDir: "./e2e-live/artifacts/results",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.GS_LIVE_URL ?? "http://localhost:3000",
    viewport: { width: 1920, height: 1080 },
    ...(channel ? { channel } : {}),
    // Traces and videos can contain workspace data: off by default.
    trace: "off",
    video: "off",
  },
});
