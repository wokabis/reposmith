import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";
import { BASE_PATH } from "./lib/site.ts";

const nextConfig: NextConfig = {
  // Static export: `next build` writes plain HTML/CSS/JS to `out/`,
  // which is what GitHub Pages serves.
  output: "export",
  basePath: BASE_PATH,
  trailingSlash: false,
  images: { unoptimized: true },
  poweredByHeader: false,
  // This directory has its own lockfile inside a larger repository.
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
};

export default nextConfig;
