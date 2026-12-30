import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@shambashield/shared"],
  // Keep one canonical AGENTS.md at the repository root.
  agentRules: false,
};

export default nextConfig;
