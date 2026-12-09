import { createServiceClient, requireUserForWrite } from "../../../../../../../lib/api/auth";
import { handler, json, options, readJson } from "../../../../../../../lib/api/http";
import { RATE_LIMITS, rateLimit } from "../../../../../../../lib/api/rate-limit";
import { createComment } from "../../../../../../../lib/api/services/afterword";
import { parseAfterwordComment } from "../../../../../../../lib/api/validation";

type Context = { params: Promise<{ id: string }> };

export const OPTIONS = options;

/**
 * POST /api/v1/afterword/posts/:id/comments — body: { body, parentId? }.
 * Without parentId it's a comment; with it, a reply to that (level-1) comment.
 */
export const POST = handler(async (request: Request, context: Context) => {
  const { id } = await context.params;
  const { user } = await requireUserForWrite(request);
  const input = parseAfterwordComment(await readJson(request));
  await rateLimit(RATE_LIMITS.afterword, user.id);
  return json({ comment: await createComment(createServiceClient(), user.id, id, input) }, 201);
});
