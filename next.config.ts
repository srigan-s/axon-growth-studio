import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next dev` and `next build` must not share an output directory (the e2e suite runs both).
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
};

export default nextConfig;
