import type { Metadata } from "next";

/**
 * Public address of the website, used in link previews, the sitemap and canonical links.
 * Host-neutral: set NEXT_PUBLIC_SITE_URL (e.g. https://booklod.com, or the workers.dev
 * address on Cloudflare) when building. It is baked in at build time, so it is a build
 * variable, not a Worker secret. On Vercel it falls back to the project's production address.
 */
export const SITE_URL = (() => {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : "")).origin;
  } catch {
    return "http://localhost:3000";
  }
})();

export const SITE_NAME = "Booklod";
export const SITE_DESCRIPTION =
  "Booklod is a personal book tracker. Log what you've read and what you own, rate and take notes, and see your reading year at a glance.";

const OG_IMAGE = {
  url: "/og.jpg",
  width: 1200,
  height: 630,
  alt: "Booklod: Your books. Your reading. Your archive.",
};

interface PageInfo {
  title: string;
  description: string;
  path: string;
  /** False keeps the page out of search results. Link previews still work. */
  index?: boolean;
}

/** Title, description and link preview for one page. Next.js doesn't merge `openGraph`, so each page gets all of it. */
export function pageMetadata({ title, description, path, index = true }: PageInfo): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE_NAME, locale: "en_US", title, description, url: path, images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE] },
    ...(index ? {} : { robots: { index: false } }),
  };
}
