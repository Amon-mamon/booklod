import { createServiceClient, readBearerToken } from "../../../../../lib/api/auth";
import { ApiError, handler, json } from "../../../../../lib/api/http";
import { RATE_LIMITS, clientIp, rateLimit } from "../../../../../lib/api/rate-limit";
import { isValidWebhookAuth } from "../../../../../lib/api/services/billing";
import { sweepUnusedImages } from "../../../../../lib/api/services/image-maintenance";

// Lists every object and every reference in one run.
export const maxDuration = 60;

/**
 * POST /api/v1/automation/storage-cleanup — deletes uploaded covers and
 * profile photos that no library or profile uses any more (e.g. a delete
 * that failed after a save, or a profile row edited directly). Objects
 * younger than 1 hour are kept, so it never races a save in progress. Meant
 * to run once a day from n8n. Server to server only: Authorization must be
 * "Bearer <AUTOMATION_SECRET>". No CORS preflight.
 * Response: { objects, referenced, tooNew, deleted, remaining }.
 * At scale (many user folders) this will need a cursor over folders per call.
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

  const response = json(await sweepUnusedImages(createServiceClient()));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
