// OpenNext adapter config for Cloudflare Workers (see wrangler.jsonc).
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Read-only cache in the Worker's static assets (no R2/KV/binding needed): the
// prerendered pages (home, about, pricing, ...) are served from the build
// instead of being rendered again on every request. Nothing uses ISR,
// unstable_cache or "use cache". The one cached fetch, the Open Library search
// (lib/api/services/openlibrary.ts, revalidate 3600), is NOT cached on Workers:
// this cache can't be written, so each search logs a harmless "Failed to set to
// read-only cache" line. Add an R2/KV cache here if that ever matters.
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
