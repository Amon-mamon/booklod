import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AfterwordAuthor,
  AfterwordComment,
  AfterwordFeedPage,
  AfterwordPost,
  AfterwordThread,
} from "../../../features/shared/types";
import { ApiError, fromDatabaseError } from "../http";
import { allowedImageHost, displayNameError, isUuid, type AfterwordBookInput } from "../validation";
import { PHOTO_BUCKET, canonicalOwnUrl, onStorageHost } from "./storage";

// Every query here runs with the service-role client (RLS does not apply), so
// each write is scoped by user id by hand. See supabase/migrations/20261209000001_afterword.sql.

export const FEED_PAGE_SIZE = 20;
const MAX_COMMENTS = 1000;
const POST_COLUMNS =
  "id, user_id, body, book_key, book_title, book_author, book_cover_id, created_at, updated_at, afterword_comments(count)";
const COMMENT_COLUMNS = "id, post_id, parent_id, user_id, body, created_at, updated_at";
/** Only for an empty name. */
const FALLBACK_NAME = "Reader";

interface PostRow {
  id: string;
  user_id: string;
  body: string;
  book_key: string;
  book_title: string;
  book_author: string;
  book_cover_id: number | null;
  created_at: string;
  updated_at: string;
  afterword_comments?: { count: number }[];
}

interface CommentRow {
  id: string;
  post_id: string;
  parent_id: string | null;
  user_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Authors (name + photo from public.profiles)
// ---------------------------------------------------------------------------

/** Short content hash so avatar URLs change when the photo does (safe to cache forever). */
function photoVersion(photo: string): string {
  return createHash("sha1").update(photo).digest("hex").slice(0, 12);
}

/**
 * An https photo only when it's from an allowed host (Google sign-in) or is
 * this user's own upload in the photos bucket (canonical URL); else "".
 * Users can write profiles.data.photoUrl directly (RLS), so this stops a
 * tracking pixel or someone else's photo showing up as their avatar.
 */
function safeHttpsPhoto(userId: string, photo: string): string {
  let url: URL;
  try {
    url = new URL(photo);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || url.username || url.password || !allowedImageHost(url.host)) return "";
  if (onStorageHost(photo)) return canonicalOwnUrl(photo, PHOTO_BUCKET, userId) || "";
  return photo;
}

/**
 * Uploaded photos are public Storage URLs (and Google photos are https), so
 * they're returned directly. Only rows the image backfill hasn't reached
 * yet still hold a data URL, served through the avatar route.
 */
export function avatarUrl(userId: string, photo: string): string {
  if (photo.startsWith("https://")) return safeHttpsPhoto(userId, photo);
  if (photo.startsWith("data:image/")) return `/api/v1/afterword/avatars/${userId}?v=${photoVersion(photo)}`;
  return "";
}

async function loadAuthors(db: SupabaseClient, userIds: string[]): Promise<Map<string, AfterwordAuthor>> {
  const ids = [...new Set(userIds)];
  const authors = new Map<string, AfterwordAuthor>();
  if (ids.length === 0) return authors;
  const { data, error } = await db
    .from("profiles")
    .select("id, name:data->>name, photo:data->>photoUrl")
    .in("id", ids);
  if (error) throw fromDatabaseError(error, "Unable to load Afterword.");
  for (const row of (data || []) as { id: string; name: string | null; photo: string | null }[]) {
    // Profiles can be written outside PATCH /me, so check the name rules on read too.
    const name = row.name?.trim() || "";
    authors.set(row.id, {
      id: row.id,
      name: name && !displayNameError(name) ? name : FALLBACK_NAME,
      photoUrl: avatarUrl(row.id, row.photo || ""),
    });
  }
  return authors;
}

function authorOf(authors: Map<string, AfterwordAuthor>, id: string): AfterwordAuthor {
  return authors.get(id) || { id, name: FALLBACK_NAME, photoUrl: "" };
}

function toPost(row: PostRow, authors: Map<string, AfterwordAuthor>, viewerId: string): AfterwordPost {
  return {
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    book: { key: row.book_key, title: row.book_title, author: row.book_author, coverId: row.book_cover_id },
    author: authorOf(authors, row.user_id),
    commentCount: row.afterword_comments?.[0]?.count ?? 0,
    isMine: row.user_id === viewerId,
  };
}

function toComment(row: CommentRow, authors: Map<string, AfterwordAuthor>, viewerId: string): AfterwordComment {
  return {
    id: row.id,
    postId: row.post_id,
    parentId: row.parent_id,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    author: authorOf(authors, row.user_id),
    isMine: row.user_id === viewerId,
  };
}

// ---------------------------------------------------------------------------
// Feed cursor: "<created_at>|<id>" of the last post, base64url-encoded.
// ---------------------------------------------------------------------------
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export function encodeCursor(row: { created_at: string; id: string }): string {
  return Buffer.from(`${row.created_at}|${row.id}`).toString("base64url");
}

export function decodeCursor(cursor: string): { createdAt: string; id: string } {
  const [createdAt, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  // Strict checks: these values are interpolated into a PostgREST filter.
  if (!createdAt || !id || !ISO_TIMESTAMP.test(createdAt) || !isUuid(id)) {
    throw new ApiError("bad_request", "\"cursor\" is invalid.");
  }
  return { createdAt, id };
}

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------

/** Newest first, FEED_PAGE_SIZE at a time. */
export async function listPosts(db: SupabaseClient, viewerId: string, cursor?: string | null): Promise<AfterwordFeedPage> {
  let query = db
    .from("afterword_posts")
    .select(POST_COLUMNS)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(FEED_PAGE_SIZE + 1);
  if (cursor) {
    const { createdAt, id } = decodeCursor(cursor);
    query = query.or(`created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.${id})`);
  }
  const { data, error } = await query;
  if (error) throw fromDatabaseError(error, "Unable to load Afterword.");
  const rows = (data || []) as PostRow[];
  const page = rows.slice(0, FEED_PAGE_SIZE);
  const authors = await loadAuthors(db, page.map((r) => r.user_id));
  return {
    posts: page.map((row) => toPost(row, authors, viewerId)),
    nextCursor: rows.length > FEED_PAGE_SIZE ? encodeCursor(page[page.length - 1]) : null,
  };
}

async function findPostRow(db: SupabaseClient, id: string): Promise<PostRow> {
  if (!isUuid(id)) throw new ApiError("not_found", "This post no longer exists.");
  const { data, error } = await db.from("afterword_posts").select(POST_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw fromDatabaseError(error, "Unable to load this post.");
  if (!data) throw new ApiError("not_found", "This post no longer exists.");
  return data as PostRow;
}

/** A post with its comments grouped into threads (comment → replies), oldest first. */
export async function getPost(
  db: SupabaseClient,
  viewerId: string,
  id: string,
): Promise<{ post: AfterwordPost; comments: AfterwordThread[] }> {
  const row = await findPostRow(db, id);
  const { data, error } = await db
    .from("afterword_comments")
    .select(COMMENT_COLUMNS)
    .eq("post_id", id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(MAX_COMMENTS);
  if (error) throw fromDatabaseError(error, "Unable to load comments.");
  const commentRows = (data || []) as CommentRow[];
  const authors = await loadAuthors(db, [row.user_id, ...commentRows.map((c) => c.user_id)]);

  const threads: AfterwordThread[] = [];
  const byId = new Map<string, AfterwordThread>();
  for (const c of commentRows) {
    if (c.parent_id) continue;
    const thread = { ...toComment(c, authors, viewerId), replies: [] };
    byId.set(c.id, thread);
    threads.push(thread);
  }
  for (const c of commentRows) {
    if (c.parent_id) byId.get(c.parent_id)?.replies.push(toComment(c, authors, viewerId));
  }
  return { post: toPost(row, authors, viewerId), comments: threads };
}

export async function createPost(
  db: SupabaseClient,
  userId: string,
  input: { body: string; book: AfterwordBookInput },
): Promise<AfterwordPost> {
  const { data, error } = await db
    .from("afterword_posts")
    .insert({
      user_id: userId,
      body: input.body,
      book_key: input.book.key,
      book_title: input.book.title,
      book_author: input.book.author,
      book_cover_id: input.book.coverId,
    })
    .select(POST_COLUMNS)
    .single();
  if (error) throw fromDatabaseError(error, "Unable to publish your post.");
  return toPost(data as PostRow, await loadAuthors(db, [userId]), userId);
}

/** Throws 404 if the post is gone and 403 if it belongs to someone else. */
async function requireOwnPost(db: SupabaseClient, userId: string, id: string): Promise<PostRow> {
  const row = await findPostRow(db, id);
  if (row.user_id !== userId) throw new ApiError("forbidden", "You can only change your own posts.");
  return row;
}

export async function updatePost(db: SupabaseClient, userId: string, id: string, body: string): Promise<AfterwordPost> {
  await requireOwnPost(db, userId, id);
  const { data, error } = await db
    .from("afterword_posts")
    .update({ body, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .select(POST_COLUMNS)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, "Unable to update your post.");
  if (!data) throw new ApiError("not_found", "This post no longer exists.");
  return toPost(data as PostRow, await loadAuthors(db, [userId]), userId);
}

/** Deleting a post removes its comments and replies too (foreign-key cascade). */
export async function deletePost(db: SupabaseClient, userId: string, id: string): Promise<void> {
  await requireOwnPost(db, userId, id);
  const { error } = await db.from("afterword_posts").delete().eq("id", id).eq("user_id", userId);
  if (error) throw fromDatabaseError(error, "Unable to delete your post.");
}

// ---------------------------------------------------------------------------
// Comments (level 1) and replies (level 2)
// ---------------------------------------------------------------------------

async function findCommentRow(db: SupabaseClient, id: string): Promise<CommentRow> {
  if (!isUuid(id)) throw new ApiError("not_found", "This comment no longer exists.");
  const { data, error } = await db.from("afterword_comments").select(COMMENT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw fromDatabaseError(error, "Unable to load this comment.");
  if (!data) throw new ApiError("not_found", "This comment no longer exists.");
  return data as CommentRow;
}

/**
 * Adds a comment, or a reply when parentId is set. A reply must answer a
 * level-1 comment on the same post; the database trigger enforces the same.
 */
export async function createComment(
  db: SupabaseClient,
  userId: string,
  postId: string,
  input: { body: string; parentId: string | null },
): Promise<AfterwordComment> {
  await findPostRow(db, postId);
  if (input.parentId) {
    const parent = await findCommentRow(db, input.parentId);
    if (parent.post_id !== postId) throw new ApiError("bad_request", "That comment belongs to a different post.");
    if (parent.parent_id) throw new ApiError("bad_request", "You can reply to comments, not to other replies.");
  }
  const { data, error } = await db
    .from("afterword_comments")
    .insert({ post_id: postId, parent_id: input.parentId, user_id: userId, body: input.body })
    .select(COMMENT_COLUMNS)
    .single();
  if (error) throw fromDatabaseError(error, "Unable to post your comment.");
  return toComment(data as CommentRow, await loadAuthors(db, [userId]), userId);
}

async function requireOwnComment(db: SupabaseClient, userId: string, id: string): Promise<CommentRow> {
  const row = await findCommentRow(db, id);
  if (row.user_id !== userId) throw new ApiError("forbidden", "You can only change your own comments.");
  return row;
}

export async function updateComment(db: SupabaseClient, userId: string, id: string, body: string): Promise<AfterwordComment> {
  await requireOwnComment(db, userId, id);
  const { data, error } = await db
    .from("afterword_comments")
    .update({ body, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .select(COMMENT_COLUMNS)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, "Unable to update your comment.");
  if (!data) throw new ApiError("not_found", "This comment no longer exists.");
  return toComment(data as CommentRow, await loadAuthors(db, [userId]), userId);
}

/** Deleting a comment also removes its replies (foreign-key cascade). */
export async function deleteComment(db: SupabaseClient, userId: string, id: string): Promise<{ postId: string }> {
  const row = await requireOwnComment(db, userId, id);
  const { error } = await db.from("afterword_comments").delete().eq("id", id).eq("user_id", userId);
  if (error) throw fromDatabaseError(error, "Unable to delete your comment.");
  return { postId: row.post_id };
}

// ---------------------------------------------------------------------------
// Avatars: new photos are Storage URLs (avatarUrl returns them directly). Old
// rows can still hold a data URL, too large to embed in every feed response,
// so those are served as cacheable images until the backfill converts them.
// ---------------------------------------------------------------------------

const DATA_URL = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i;

/** Only people who have posted or commented in Afterword have a public avatar here. */
export async function loadAvatar(
  db: SupabaseClient,
  userId: string,
): Promise<{ contentType: string; bytes: Buffer } | { redirect: string } | null> {
  if (!isUuid(userId)) return null;
  const [posts, comments] = await Promise.all([
    db.from("afterword_posts").select("id", { count: "exact", head: true }).eq("user_id", userId),
    db.from("afterword_comments").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (posts.error || comments.error) throw new ApiError("internal_error", "Unable to load this photo.");
  if (!posts.count && !comments.count) return null;

  const { data, error } = await db.from("profiles").select("photo:data->>photoUrl").eq("id", userId).maybeSingle();
  if (error) throw fromDatabaseError(error, "Unable to load this photo.");
  const photo = (data as { photo: string | null } | null)?.photo || "";
  if (photo.startsWith("https://")) {
    const safe = safeHttpsPhoto(userId, photo);
    return safe ? { redirect: safe } : null;
  }
  const match = DATA_URL.exec(photo);
  if (!match) return null;
  const contentType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  return { contentType, bytes: Buffer.from(match[2], "base64") };
}
