import { onCloudflare } from "./hosting";
import { ApiError } from "./http";
import { createServiceClient, isServiceRoleConfigured } from "./service-client";

/**
 * Fixed-window rate limiter. Counts live in Supabase (public.rate_limit_hit) so
 * every server instance shares them. The in-memory count is the fallback when
 * the database call fails, so a database problem doesn't lock everyone out, and
 * (Vercel/local only) when the service key is unset. On Cloudflare a missing
 * service key is a configuration error (server_misconfigured).
 */
interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();
const MAX_KEYS = 10_000;

export interface RateLimitRule {
  /** Bucket name, e.g. "search". */
  name: string;
  limit: number;
  windowMs: number;
}

export const RATE_LIMITS = {
  /** Open Library proxy: search + editions. */
  lookup: { name: "lookup", limit: 30, windowMs: 60_000 },
  /** Any state-changing request. */
  write: { name: "write", limit: 60, windowMs: 60_000 },
  /** Public, unauthenticated reads (shared shelves, plans, settings). */
  public: { name: "public", limit: 60, windowMs: 60_000 },
  /** Afterword avatar images (public, cached by clients). */
  avatar: { name: "avatar", limit: 300, windowMs: 60_000 },
  /** Admin API. */
  admin: { name: "admin", limit: 120, windowMs: 60_000 },
  /** POST /billing/sync, per user: each call hits the RevenueCat REST API. */
  billingSync: { name: "billing-sync", limit: 10, windowMs: 60_000 },
  /**
   * POST /billing/webhook, per IP. RevenueCat sends from a few shared IPs and
   * can burst during renewals, so this is generous; it mainly slows guessing
   * of the webhook secret.
   */
  webhook: { name: "webhook", limit: 300, windowMs: 60_000 },
  /** GET /automation/*, per IP: n8n makes one call per user. Also slows guessing of the key. */
  automation: { name: "automation", limit: 300, windowMs: 60_000 },
  /** GET /recap/slides/*, per user: drawing an image is the most expensive thing the API does. */
  recapSlide: { name: "recap-slide", limit: 40, windowMs: 60_000 },
  /** Creating Afterword posts and comments/replies (one shared bucket), per user, on top of the write limit. */
  afterword: { name: "afterword", limit: 20, windowMs: 10 * 60_000 },
  /** POST /reports, per user, on top of the write limit. */
  report: { name: "report", limit: 5, windowMs: 60 * 60_000 },
} satisfies Record<string, RateLimitRule>;

function sweep(now: number) {
  if (windows.size < MAX_KEYS) return;
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key);
  }
  // Still full (an attack with many keys): drop the oldest entries.
  if (windows.size >= MAX_KEYS) {
    const excess = windows.size - MAX_KEYS + 1000;
    let removed = 0;
    for (const key of windows.keys()) {
      windows.delete(key);
      if (++removed >= excess) break;
    }
  }
}

/**
 * Best-effort client IP, chosen by platform so a client can't pick its own.
 * - Cloudflare Workers: only cf-connecting-ip, which Cloudflare's edge always
 *   overwrites. X-Real-IP / X-Forwarded-For reach the Worker as the client sent them.
 * - Vercel: x-real-ip is set by Vercel's proxy; otherwise the LAST
 *   x-forwarded-for hop (added by our proxy; the first hop is client-controlled).
 *   cf-connecting-ip is never trusted there: any client can send it.
 */
export function clientIp(request: Request): string {
  if (onCloudflare()) {
    const ip = request.headers.get("cf-connecting-ip");
    return ip ? ip.trim().slice(0, 64) : "unknown";
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim().slice(0, 64);
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded.split(",").map((h) => h.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1].slice(0, 64);
  }
  return "unknown";
}

function tooMany(seconds: number): ApiError {
  const wait = seconds < 120 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;
  return new ApiError("rate_limited", `Too many requests. Try again in ${wait}.`);
}

/** Throws a 429 ApiError once `subject` passes the rule's limit for this window. */
export async function rateLimit(rule: RateLimitRule, subject: string, now = Date.now()): Promise<void> {
  // A Worker's memory is per isolate and short-lived, so an in-memory count there
  // limits next to nothing: without the shared database count, refuse instead.
  if (onCloudflare() && !isServiceRoleConfigured()) {
    throw new ApiError("server_misconfigured", "Rate limiting needs SUPABASE_SERVICE_ROLE_KEY set on the server.");
  }
  if (isServiceRoleConfigured()) {
    const { data, error } = await createServiceClient().rpc("rate_limit_hit", {
      p_key: `${rule.name}:${subject}`,
      p_limit: rule.limit,
      p_window_ms: rule.windowMs,
    });
    if (!error && typeof data === "number") {
      if (data > 0) throw tooMany(data);
      return;
    }
    console.error("[api] rate_limit_hit failed, using the in-memory limit", error);
  }
  sweep(now);
  const key = `${rule.name}:${subject}`;
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + rule.windowMs });
    return;
  }
  current.count += 1;
  if (current.count > rule.limit) {
    throw tooMany(Math.max(1, Math.ceil((current.resetAt - now) / 1000)));
  }
}

/** Test helper. */
export function resetRateLimits() {
  windows.clear();
}
