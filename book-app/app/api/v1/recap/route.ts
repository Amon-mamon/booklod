import { requireUser } from "../../../../lib/api/auth";
import { handler, json, options } from "../../../../lib/api/http";
import { loadLibrary } from "../../../../lib/api/services/library";
import { buildRecap, describeSlides } from "../../../../lib/api/services/recap";
import { parseTimeZone } from "../../../../lib/api/validation";

export const OPTIONS = options;

/** GET /api/v1/recap?tz=Asia/Manila — period and slide descriptions of "Your Year in Books". */
export const GET = handler(async (request: Request) => {
  const timeZone = parseTimeZone(new URL(request.url).searchParams.get("tz"));
  const { user, supabase } = await requireUser(request);
  const { books } = await loadLibrary(supabase, user.id);
  const recap = buildRecap(books, timeZone);
  return json({ year: recap.year, start: recap.start, end: recap.end, slides: describeSlides(recap) });
});
