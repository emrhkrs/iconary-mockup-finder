import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api", "/account", "/library", "/access/verify", "/access/open", "/access/library", "/auth"] }],
    sitemap: `${publicEnv.siteUrl()}/sitemap.xml`,
  };
}
