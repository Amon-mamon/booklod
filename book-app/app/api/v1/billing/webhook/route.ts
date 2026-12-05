import { createServiceClient } from "../../../../../lib/api/auth";
import { ApiError, handler, json, options, readJson } from "../../../../../lib/api/http";
import { RATE_LIMITS, clientIp, rateLimit } from "../../../../../lib/api/rate-limit";
import { handleWebhookEvent, isValidWebhookAuth, webhookSecret } from "../../../../../lib/api/services/billing";
import { parseRevenueCatWebhook } from "../../../../../lib/api/validation";

export const OPTIONS = options;

// RevenueCat events are a few KB; anything much bigger is not from them.
const WEBHOOK_BODY_BYTES = 64 * 1024;

/**
 * POST /api/v1/billing/webhook — RevenueCat only. Authorization must equal
 * REVENUECAT_WEBHOOK_AUTH. The event only triggers a sync from the REST API,
 * so replays change nothing. Unknown users get 200 so RevenueCat stops retrying.
 */
export const POST = handler(async (request: Request) => {
  await rateLimit(RATE_LIMITS.webhook, clientIp(request));
  const secret = webhookSecret();
  if (!isValidWebhookAuth(request.headers.get("authorization"), secret)) {
    throw new ApiError("unauthorized", "Invalid webhook authorization.");
  }
  const event = parseRevenueCatWebhook(await readJson(request, WEBHOOK_BODY_BYTES));
  if (!event.appUserId && event.transferUserIds.length === 0) return json({ ok: true, ignored: true });
  const result = await handleWebhookEvent(createServiceClient(), event);
  return json({ ok: true, ignored: result.ignored });
});
