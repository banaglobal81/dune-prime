import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Project instructions for AI agents live in the root CLAUDE.md.
  agentRules: false,
  poweredByHeader: false,
  // The shared package ships TypeScript source.
  transpilePackages: ["@dune-prime/core"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
};

export default nextConfig;
