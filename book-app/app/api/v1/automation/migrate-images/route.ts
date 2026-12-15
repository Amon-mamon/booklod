import { createServiceClient, readBearerToken } from "../../../../../lib/api/auth";
import { ApiError, handler, json } from "../../../../../lib/api/http";
import { RATE_LIMITS, clientIp, rateLimit } from "../../../../../lib/api/rate-limit";
import { isValidWebhookAuth } from "../../../../../lib/api/services/billing";
import { backfillImages } from "../../../../../lib/api/services/image-maintenance";
import { parseImageBackfillQuery } from "../../../../../lib/api/validation";

// Uploads for a few large libraries can take a while; each batch also stops
// starting new users after 30 s (BACKFILL_BUDGET_MS).
export const maxDuration = 60;

/**
 * POST /api/v1/automation/migrate-images?after=<uuid>&limit=2 — one batch of
 * the one-off backfill that moves base64 covers and profile photos saved
 * before Storage into the book-covers / profile-photos buckets. Server to
 * server only: Authorization must be "Bearer <AUTOMATION_SECRET>". No CORS
 * preflight, so browsers can't call it from another site.
 *
 * Call it without "after", then again with after=<nextCursor> until
 * nextCursor is null (limit: 1-20, default 2). Safe to re-run any time: converted users are no longer
 * candidates. Users counted in "failed" (Read-Only Mode, an invalid image, a
 * busy library) keep their data URLs, which still display; a later pass
 * retries them. Response:
 * { users, coversConverted, photosConverted, failed, remaining, nextCursor }.
 */
export const POST = handler(async (request: Request) => {
  await rateLimit(RATE_LIMITS.automation, clientIp(request));
  const secret = process.env.AUTOMATION_SECRET;
  if (!secret || secret.length < 32) {
    throw new ApiError("server_misconfigured", "Automation is not configured on the server.");
  }
  if (!isValidWebhookAuth(readBearerToken(request), secret)) {
    throw new ApiError("unauthorized", "Invalid automation key.");
  }

  const { after, limit } = parseImageBackfillQuery(new URL(request.url).searchParams);
  // Service role: RLS does not apply. Each user is converted on their own rows only.
  const response = json(await backfillImages(createServiceClient(), after, limit));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
