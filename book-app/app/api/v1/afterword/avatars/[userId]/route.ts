import { NextResponse } from "next/server";
import { createServiceClient } from "../../../../../../lib/api/auth";
import { ApiError, handler, options } from "../../../../../../lib/api/http";
import { RATE_LIMITS, clientIp, rateLimit } from "../../../../../../lib/api/rate-limit";
import { loadAvatar } from "../../../../../../lib/api/services/afterword";

type Context = { params: Promise<{ userId: string }> };

export const OPTIONS = options;

/**
 * GET /api/v1/afterword/avatars/:userId?v=... — profile photo of someone who
 * has posted or commented in Afterword. Unauthenticated so <img> tags work;
 * the ?v= hash changes with the photo, so responses can be cached for a long time.
 */
export const GET = handler(async (request: Request, context: Context) => {
  await rateLimit(RATE_LIMITS.avatar, clientIp(request));
  const { userId } = await context.params;
  const avatar = await loadAvatar(createServiceClient(), userId);
  if (!avatar) throw new ApiError("not_found", "No photo.");
  if ("redirect" in avatar) return NextResponse.redirect(avatar.redirect, 302);
  return new NextResponse(new Uint8Array(avatar.bytes), {
    status: 200,
    headers: {
      "Content-Type": avatar.contentType,
      "Content-Length": String(avatar.bytes.byteLength),
      "Cache-Control": "public, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
    },
  });
});
