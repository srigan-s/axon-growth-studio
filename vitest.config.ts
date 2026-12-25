import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "domain",
          environment: "node",
          include: ["tests/**/*.test.ts"],
          // Measured: every domain test runs in <1s except the gitleaks spawn (~4s) on an idle machine.
          // Under CPU contention (2x oversubscribed cores) the default 5s/10s limits produced spurious
          // timeouts in fixture-parsing tests (see docs/BLOCK_G.md, test reliability). 30s keeps a
          // 7x margin over the slowest idle test and still fails a genuine hang. Assertions unchanged.
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        test: {
          name: "convex",
          environment: "edge-runtime",
          include: ["convex/**/*.test.ts"],
          testTimeout: 120_000,
          // Every test's beforeEach imports the 511-record roster fixture into a fresh in-memory
          // Convex (about 4-6s on an idle machine). hookTimeout was left at the 10s default, so
          // running all 11 files at once on a loaded machine timed out the hook (5 of 123 tests).
          // 120s matches testTimeout; maxWorkers caps parallel files so setup is not CPU-starved.
          // Per-test isolation is unchanged. See docs/DECISIONS.md D31.
          hookTimeout: 120_000,
          maxWorkers: 4,
          // Vitest requires a distinct groupOrder when projects differ in maxWorkers. Running the
          // convex project as its own group after the domain project also avoids cross-project contention.
          sequence: { groupOrder: 1 },
          server: { deps: { inline: ["convex-test"] } },
        },
      },
    ],
  },
});
