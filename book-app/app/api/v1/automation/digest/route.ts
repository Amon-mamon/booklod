import { createServiceClient, readBearerToken } from "../../../../../lib/api/auth";
import { parseUserId } from "../../../../../lib/api/admin-validation";
import { ApiError, handler, json } from "../../../../../lib/api/http";
import { RATE_LIMITS, clientIp, rateLimit } from "../../../../../lib/api/rate-limit";
import { isValidWebhookAuth } from "../../../../../lib/api/services/billing";
import { buildDigest } from "../../../../../lib/api/services/digest";
import { loadLibrary } from "../../../../../lib/api/services/library";
import { parseYear } from "../../../../../lib/api/validation";

/**
 * GET /api/v1/automation/digest?userId=<uuid>&year=2026 — one user's reading
 * stats plus their email, for the n8n digest flow. Server to server only:
 * Authorization must be "Bearer <AUTOMATION_SECRET>". No CORS preflight, so
 * browsers can't call it from another site.
 */
export const GET = handler(async (request: Request) => {
  await rateLimit(RATE_LIMITS.automation, clientIp(request));
  const secret = process.env.AUTOMATION_SECRET;
  if (!secret || secret.length < 32) {
    throw new ApiError("server_misconfigured", "Automation is not configured on the server.");
  }
  if (!isValidWebhookAuth(readBearerToken(request), secret)) {
    throw new ApiError("unauthorized", "Invalid automation key.");
  }

  const params = new URL(request.url).searchParams;
  const userId = parseUserId(params.get("userId") ?? "");
  const year = parseYear(params.get("year"));

  // Service role: RLS does not apply, so everything below is scoped to userId.
  const admin = createServiceClient();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error && error.status !== 404) {
    console.error("[api] automation digest user lookup failed", error);
    throw new ApiError("internal_error", "Unable to load that user.");
  }
  // The address comes from Supabase Auth: users can edit the copy in their own profile row.
  const email = data?.user?.email;
  if (!email) throw new ApiError("not_found", "User not found.");

  const { books } = await loadLibrary(admin, userId);
  const response = json({ ...buildDigest(books, year), email });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
