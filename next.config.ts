import type { NextConfig } from "next";

// Sites allowed to show the tool in an <iframe> (space-separated). Others are blocked (clickjacking protection).
const EMBED_ORIGINS =
  process.env.EMBED_ORIGINS || "https://encircletechnologies.com https://www.encircletechnologies.com";

const nextConfig: NextConfig = {
  // Saved scans and leads must never be packed into a deployment.
  outputFileTracingExcludes: { "/**": ["./data/**"] },
  // Files the browser and the checks read at run time, which Next can't detect by itself.
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/@sparticuz/chromium/bin/**",
      "./node_modules/playwright-core/**",
      "./node_modules/axe-core/axe*.js",
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: `frame-ancestors 'self' ${EMBED_ORIGINS}` },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  // Development only: extra hosts allowed to load the dev server (e.g. "192.168.10.32" to demo
  // on the office network). Space-separated. Has no effect on production builds.
  allowedDevOrigins: (process.env.ALLOWED_DEV_ORIGINS ?? "").split(/\s+/).filter(Boolean),
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
