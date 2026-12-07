import type { MetadataRoute } from "next";
import { SITE_URL } from "../lib/site";

// /app and /signin stay crawlable on purpose: their "noindex" only works if it can be read.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
