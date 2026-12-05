import { createServiceClient, requireUserForWrite } from "../../../../../lib/api/auth";
import { handler, json, options } from "../../../../../lib/api/http";
import { RATE_LIMITS, rateLimit } from "../../../../../lib/api/rate-limit";
import { syncBilling } from "../../../../../lib/api/services/billing";
import { getOrCreateProfile } from "../../../../../lib/api/services/profile";

export const OPTIONS = options;

/**
 * POST /api/v1/billing/sync — re-reads the user's purchases from RevenueCat
 * (after a purchase, a restore, or on app start) and returns { profile }.
 * The request body is ignored: purchase data never comes from the client.
 */
export const POST = handler(async (request: Request) => {
  const { user, supabase } = await requireUserForWrite(request);
  await rateLimit(RATE_LIMITS.billingSync, user.id);
  await syncBilling(createServiceClient(), user.id);
  return json({ profile: await getOrCreateProfile(supabase, user) });
});
