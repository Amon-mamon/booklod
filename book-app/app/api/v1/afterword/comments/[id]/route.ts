import { createServiceClient, requireUserForWrite } from "../../../../../../lib/api/auth";
import { handler, json, noContent, options, readJson } from "../../../../../../lib/api/http";
import { deleteComment, updateComment } from "../../../../../../lib/api/services/afterword";
import { parseAfterwordCommentPatch } from "../../../../../../lib/api/validation";

type Context = { params: Promise<{ id: string }> };

export const OPTIONS = options;

/** PATCH /api/v1/afterword/comments/:id — owner only. Body: { body }. */
export const PATCH = handler(async (request: Request, context: Context) => {
  const { id } = await context.params;
  const { user } = await requireUserForWrite(request);
  const { body } = parseAfterwordCommentPatch(await readJson(request));
  return json({ comment: await updateComment(createServiceClient(), user.id, id, body) });
});

/** DELETE /api/v1/afterword/comments/:id — owner only; a comment's replies go with it. */
export const DELETE = handler(async (request: Request, context: Context) => {
  const { id } = await context.params;
  const { user } = await requireUserForWrite(request);
  await deleteComment(createServiceClient(), user.id, id);
  return noContent();
});
