import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next dev`, `next build` and the browser tests must not share an output directory.
  distDir:
    process.env.E2E === "1"
      ? ".next-e2e"
      : process.env.NODE_ENV === "development"
        ? ".next-dev"
        : ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  // Pages that were merged into others. Old links keep working.
  redirects: async () =>
    Object.entries({
      "/strategies": "/discovery",
      "/shortlist": "/organizations?view=shortlist",
      "/pipeline": "/organizations?view=pipeline",
      "/opportunities": "/organizations",
      "/activity": "/settings?tab=log",
    }).map(([source, destination]) => ({ source, destination, permanent: false })),
};

export default nextConfig;
