import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  distDir: process.env.NEXT_DIST_DIR || ".next",
  devIndicators: false,
  reactStrictMode: true,
  // Match the bounded read-only API budget for a cold player/history response.
  // Short proxy defaults otherwise turn a valid ongoing API read into HTTP 500.
  experimental: {proxyTimeout: 120000},
  async rewrites() {
    const apiBase = process.env.BASKET_API_INTERNAL_URL || "http://127.0.0.1:8010";
    return [
      {
        source: "/api/backend/:path*",
        destination: `${apiBase}/:path*`,
      },
    ];
  },
};

export default nextConfig;
