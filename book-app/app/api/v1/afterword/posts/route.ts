import { createServiceClient, requireUser, requireUserForWrite } from "../../../../../lib/api/auth";
import { handler, json, options, readJson } from "../../../../../lib/api/http";
import { RATE_LIMITS, rateLimit } from "../../../../../lib/api/rate-limit";
import { createPost, listPosts } from "../../../../../lib/api/services/afterword";
import { parseAfterwordPost } from "../../../../../lib/api/validation";

export const OPTIONS = options;

/** GET /api/v1/afterword/posts?cursor=... — community posts, newest first. */
export const GET = handler(async (request: Request) => {
  const { user } = await requireUser(request);
  const cursor = new URL(request.url).searchParams.get("cursor");
  return json(await listPosts(createServiceClient(), user.id, cursor));
});

/** POST /api/v1/afterword/posts — body: { body, book: { key, title, author, coverId } }. */
export const POST = handler(async (request: Request) => {
  const { user } = await requireUserForWrite(request);
  const input = parseAfterwordPost(await readJson(request));
  await rateLimit(RATE_LIMITS.afterword, user.id);
  return json({ post: await createPost(createServiceClient(), user.id, input) }, 201);
});
