import type { NextConfig } from "next";

const siteHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
];

/**
 * A Node.js server (`next start`). The public pages are still pre-rendered at build time, so
 * copy is in the HTML (SEO); only the inquiry and account routes (and /health) run per request.
 * Images are pre-optimised to WebP by `scripts/optimize-images.mjs` and served from the CDN; the
 * custom loader maps each requested width to its file.
 */
const nextConfig: NextConfig = {
  // Project instructions for AI agents live in the root CLAUDE.md; keep `next dev` from adding its own file.
  agentRules: false,
  poweredByHeader: false,
  // The shared package ships TypeScript source.
  transpilePackages: ["@dune-prime/core"],
  trailingSlash: true,
  images: {
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    // Must match WIDTHS in scripts/optimize-images.mjs.
    deviceSizes: [640, 828, 1080, 1280, 1600, 1920, 2400],
    imageSizes: [384],
  },
  experimental: {
    // Two root layouts (English at "/", the other languages) need one shared 404 page.
    globalNotFound: true,
  },
  async headers() {
    return [{ source: "/:path*", headers: siteHeaders }];
  },
};

export default nextConfig;
