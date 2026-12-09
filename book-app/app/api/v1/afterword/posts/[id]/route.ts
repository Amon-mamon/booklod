import { createServiceClient, requireUser, requireUserForWrite } from "../../../../../../lib/api/auth";
import { handler, json, noContent, options, readJson } from "../../../../../../lib/api/http";
import { deletePost, getPost, updatePost } from "../../../../../../lib/api/services/afterword";
import { parseAfterwordPostPatch } from "../../../../../../lib/api/validation";

type Context = { params: Promise<{ id: string }> };

export const OPTIONS = options;

/** GET /api/v1/afterword/posts/:id — the post and its comment threads. */
export const GET = handler(async (request: Request, context: Context) => {
  const { id } = await context.params;
  const { user } = await requireUser(request);
  return json(await getPost(createServiceClient(), user.id, id));
});

/** PATCH /api/v1/afterword/posts/:id — owner only. Body: { body }. */
export const PATCH = handler(async (request: Request, context: Context) => {
  const { id } = await context.params;
  const { user } = await requireUserForWrite(request);
  const { body } = parseAfterwordPostPatch(await readJson(request));
  return json({ post: await updatePost(createServiceClient(), user.id, id, body) });
});

/** DELETE /api/v1/afterword/posts/:id — owner only; removes its comments too. */
export const DELETE = handler(async (request: Request, context: Context) => {
  const { id } = await context.params;
  const { user } = await requireUserForWrite(request);
  await deletePost(createServiceClient(), user.id, id);
  return noContent();
});
