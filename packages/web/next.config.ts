import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@pgsage/core"],
  // TypeScript and ESLint are checked separately via turbo (tsc + eslint).
  // Disabling them here avoids duplicated work and keeps next build fast.
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
