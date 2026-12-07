import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Self-contained server bundle for the Docker / VPS deployment (see Dockerfile).
  // Vercel ignores this setting and uses its own output format.
  output: "standalone",
  // Workspace packages are shipped as TypeScript source.
  transpilePackages: ["@makam/domain", "@makam/cabinet-library", "@makam/calculation-engine", "@makam/cutting-optimizer", "@makam/pricing", "@makam/export"],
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
