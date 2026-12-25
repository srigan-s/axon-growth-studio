import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "domain",
          environment: "node",
          include: ["tests/**/*.test.ts"],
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
          hookTimeout: 120_000,
          maxWorkers: 4,
          // Vitest needs a distinct groupOrder when projects differ in maxWorkers.
          sequence: { groupOrder: 1 },
          server: { deps: { inline: ["convex-test"] } },
        },
      },
    ],
  },
});
