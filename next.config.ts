import type { NextConfig } from "next";

// Accounts need a small server (sessions in httpOnly cookies), so the site runs as a Next.js app
// on Vercel rather than as plain static files.
const nextConfig: NextConfig = {
  // Keep static generation predictable on small CI/build machines: use one worker and
  // render one page at a time rather than retaining several page renders concurrently.
  experimental: {
    cpus: 1,
    staticGenerationMaxConcurrency: 1,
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
