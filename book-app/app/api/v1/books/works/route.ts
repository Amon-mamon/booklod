import { requireUser } from "../../../../../lib/api/auth";
import { ApiError, handler, json, options } from "../../../../../lib/api/http";
import { RATE_LIMITS, rateLimit } from "../../../../../lib/api/rate-limit";
import { searchWorks } from "../../../../../lib/api/services/openlibrary";

export const OPTIONS = options;

/** GET /api/v1/books/works?q=... — Open Library works matching a title or author. */
export const GET = handler(async (request: Request) => {
  const { user } = await requireUser(request);
  await rateLimit(RATE_LIMITS.lookup, user.id);
  const q = (new URL(request.url).searchParams.get("q") || "").trim();
  if (q.length < 2 || q.length > 200) {
    throw new ApiError("bad_request", "\"q\" must be between 2 and 200 characters.");
  }
  return json({ results: await searchWorks(q) });
});
