import type { NextConfig } from "next";

const API_INTERNAL_URL = (process.env.API_INTERNAL_URL ?? "http://localhost:3001").replace(/\/$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@shambashield/shared"],
  // Keep one canonical AGENTS.md at the repository root.
  agentRules: false,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${API_INTERNAL_URL}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
