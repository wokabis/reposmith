import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-08");

  return [
    { url: absoluteUrl("/"), lastModified, changeFrequency: "monthly", priority: 1 },
    { url: absoluteUrl("/docs.html"), lastModified, changeFrequency: "monthly", priority: 0.9 },
    { url: absoluteUrl("/privacy.html"), lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: absoluteUrl("/terms.html"), lastModified, changeFrequency: "yearly", priority: 0.3 },
  ];
}
