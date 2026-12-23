import type { NextConfig } from "next";

// Sites allowed to show the tool in an <iframe> (space-separated). Others are blocked (clickjacking protection).
const EMBED_ORIGINS =
  process.env.EMBED_ORIGINS || "https://encircletechnologies.com https://www.encircletechnologies.com";

const nextConfig: NextConfig = {
  // Saved scans and leads must never be packed into a deployment.
  outputFileTracingExcludes: { "/**": ["./data/**"] },
  // axe-core copies its own source code into the scanned page, so the build must
  // not bundle or minify it (that caused "ReferenceError: b is not defined").
  serverExternalPackages: ["axe-core", "@axe-core/playwright"],
  // Files the browser and the checks read at run time, which Next can't detect by itself.
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/@sparticuz/chromium/bin/**",
      "./node_modules/playwright-core/**",
      "./node_modules/axe-core/**",
      "./node_modules/@axe-core/playwright/**",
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
          // Test copies stay out of Google. Set ALLOW_INDEXING=true (then rebuild) on the public site only.
          ...(process.env.ALLOW_INDEXING === "true" ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]),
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


