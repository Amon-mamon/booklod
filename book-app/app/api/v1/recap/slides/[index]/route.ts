import { requireUser } from "../../../../../../lib/api/auth";
import { handler, options, png } from "../../../../../../lib/api/http";
import { RATE_LIMITS, rateLimit } from "../../../../../../lib/api/rate-limit";
import { renderSlide } from "../../../../../../lib/api/recap/render";
import { loadLibrary } from "../../../../../../lib/api/services/library";
import { buildRecap } from "../../../../../../lib/api/services/recap";
import { parseSlideIndex, parseTimeZone } from "../../../../../../lib/api/validation";

export const OPTIONS = options;
export const maxDuration = 30;

interface Context {
  params: Promise<{ index: string }>;
}

/** GET /api/v1/recap/slides/1..5?tz=Asia/Manila — one 1080x1920 PNG of the user's recap. */
export const GET = handler(async (request: Request, context: Context) => {
  const index = parseSlideIndex((await context.params).index);
  const timeZone = parseTimeZone(new URL(request.url).searchParams.get("tz"));
  const { user, supabase } = await requireUser(request);
  await rateLimit(RATE_LIMITS.recapSlide, user.id);
  const { books } = await loadLibrary(supabase, user.id);
  return png(await renderSlide(buildRecap(books, timeZone), index));
});
