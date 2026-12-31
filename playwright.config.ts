import { defineConfig, devices } from "@playwright/test";

/** One worker: the tests walk one workspace through the demo in order. PW_CHANNEL picks an installed browser. */
const channel = process.env.PW_CHANNEL;

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3137",
    reducedMotion: "reduce",
    actionTimeout: 15_000,
    ...(channel ? { channel } : {}),
  },
  webServer: {
    command: "node e2e/server.mjs",
    url: "http://localhost:3137/health",
    env: { PORT: "3137", PHONE_PORT: "3138" },
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
});
