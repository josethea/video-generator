import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Remotion's renderer/bundler run in scripts/render.mjs, never inside Next.
  serverExternalPackages: ["@remotion/renderer", "@remotion/bundler", "esbuild"],
};

export default nextConfig;
