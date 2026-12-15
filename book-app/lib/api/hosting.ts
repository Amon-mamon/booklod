/**
 * Which platform the server runs on. Cloudflare sets HOSTING=cloudflare as a
 * plain Worker var (wrangler.jsonc, every env block); anywhere else (Vercel,
 * local next dev, tests) it is unset. Read on every call, never at import:
 * on Workers the vars reach process.env per request.
 */
export function onCloudflare(): boolean {
  return process.env.HOSTING === "cloudflare";
}
