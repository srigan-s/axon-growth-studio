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
};

export default nextConfig;
