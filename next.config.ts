import type { NextConfig } from "next";

// Accounts need a small server (sessions in httpOnly cookies), so the site runs as a Next.js app
// on Vercel rather than as plain static files.
const nextConfig: NextConfig = {
  // Keep Next.js build worker usage within the memory budget of GitHub Actions and
  // small deployment builders. Static generation is modest for this app, so one
  // worker is preferable to parallel workers competing for the Node heap.
  experimental: {
    cpus: 1,
  },
  // No source maps in the shipped site.
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  // Files no longer pass through server actions (they go straight to Storage), so the default
  // 1 MB server-action body limit applies.
  // The "Supported C++" page reads this file on the server at request time.
  outputFileTracingIncludes: { "/supported": ["./content/supported-cpp.md"] },
};

export default nextConfig;
