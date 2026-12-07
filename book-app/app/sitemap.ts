import type { MetadataRoute } from "next";
import { SITE_URL } from "../lib/site";

// Add /blog once it has posts (and remove index: false from its page).
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/pricing", "/about", "/terms", "/privacy"].map((path) => ({ url: `${SITE_URL}${path}` }));
}
