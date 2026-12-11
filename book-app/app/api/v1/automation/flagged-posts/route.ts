// Environment variable needed: AUTOMATION_SECRET
// What it is: a private key, so that only your workflow can call this address.
// Where to get it: open a terminal, run openssl rand -hex 32, and copy the text it prints. That text is your key.
// No terminal? Use the password generator in a password manager and make one with 64 letters and numbers.
// Where to put it: your app's hosting settings (environment variables), and the same key in n8n.
import { createHash, timingSafeEqual } from "node:crypto";
import { createServiceClient } from "../../../../../lib/api/auth";
import { handler } from "../../../../../lib/api/http";
import { RATE_LIMITS, clientIp, rateLimit } from "../../../../../lib/api/rate-limit";
import { listFlaggedPosts } from "../../../../../lib/api/services/reports";

/**
 * GET /api/v1/automation/flagged-posts — the newest open reports about
 * Afterword posts, for the n8n moderator email. Read only. Never says who
 * reported a post or who wrote it.
 */
export const GET = handler(async (request: Request) => {
  const automationSecret = process.env.AUTOMATION_SECRET ?? "";
  if (automationSecret.length < 32) return Response.json({ error: "Not set up" }, { status: 503 });
  const keyHash = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(keyHash(request.headers.get("authorization") ?? ""), keyHash(`Bearer ${automationSecret}`))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  await rateLimit(RATE_LIMITS.automation, clientIp(request));
  const flags = await listFlaggedPosts(createServiceClient());
  return Response.json({ flags }, { headers: { "Cache-Control": "no-store" } });
});
