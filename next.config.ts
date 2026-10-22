import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,

  /**
   * WHERE THE BUILD IS WRITTEN.
   *
   * Next puts dev and production output in the same .next folder by default,
   * so a production build run while npm run dev is up rewrites the chunk files
   * the running server has already loaded. The next request then asks for a
   * chunk by a name that no longer exists and the page dies with "Cannot find
   * module ./638.js", which looks like a code fault and is not one.
   *
   * NEXT_DIST_DIR lets a verification build be sent somewhere else. Unset, as
   * it is for npm run dev, nothing changes.
   */
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
