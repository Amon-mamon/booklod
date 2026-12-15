import type { SupabaseClient } from "@supabase/supabase-js";
import type { BookRecord } from "../../../features/shared/types";
import { ApiError, fromDatabaseError } from "../http";
import { loadLibrary, mutateLibrary } from "./library";
import {
  IMAGE_BUCKETS,
  MAX_UPLOADS_PER_REQUEST,
  PHOTO_BUCKET,
  decodeImageDataUrl,
  isDataUrl,
  listFolder,
  referencedPath,
  removePaths,
  uploadDataUrl,
  type ImageBucket,
  type StoredObject,
} from "./storage";

// Server-to-server maintenance for Storage images (automation routes, service
// role only). Every write is scoped to one user id by hand.

// ---------------------------------------------------------------------------
// Backfill: base64 covers/photos saved before Storage -> Storage URLs.
// ---------------------------------------------------------------------------

export interface BackfillResult {
  /** Users looked at in this batch. */
  users: number;
  coversConverted: number;
  photosConverted: number;
  /** Users whose images couldn't all be converted (e.g. Read-Only Mode, invalid image); retried on the next pass. */
  failed: number;
  /** Candidates after this batch. */
  remaining: number;
  /** Pass as `after` for the next batch; null when this pass is done. */
  nextCursor: string | null;
}

/**
 * Converts the library through mutateLibrary (save_library_snapshot with
 * revision; the identity operation just re-saves with uploaded covers).
 * Invalid images are left as they are. Read-Only users can't be saved
 * (save_library_snapshot refuses), so they stay on data URLs.
 */
async function backfillLibrary(db: SupabaseClient, userId: string): Promise<{ converted: number; ok: boolean }> {
  const { books } = await loadLibrary(db, userId);
  const withData = books.filter((book) => isDataUrl(book.coverUrl));
  if (withData.length === 0) return { converted: 0, ok: true };
  const valid = withData.filter((book) => decodeImageDataUrl(book.coverUrl!));
  if (valid.length === 0) return { converted: 0, ok: false };

  // Same per-request upload cap as user saves: one save per chunk of distinct images.
  const distinct = [...new Set(valid.map((book) => book.coverUrl!))];
  let saved: BookRecord[] = books;
  for (let i = 0; i < distinct.length; i += MAX_UPLOADS_PER_REQUEST) {
    const chunk = new Set(distinct.slice(i, i + MAX_UPLOADS_PER_REQUEST));
    const incoming = valid.filter((book) => chunk.has(book.coverUrl!));
    saved = (await mutateLibrary(db, userId, (current: BookRecord[]) => current, incoming)).books;
  }
  const left = saved.filter((book) => isDataUrl(book.coverUrl)).length;
  return { converted: withData.length - left, ok: left === 0 };
}

/** Compare-and-set (replace_profile_photo), so a photo the user changed meanwhile is never overwritten. */
async function backfillPhoto(db: SupabaseClient, userId: string): Promise<{ converted: number; ok: boolean }> {
  const { data, error } = await db.from("profiles").select("photo:data->>photoUrl").eq("id", userId).maybeSingle();
  if (error) throw fromDatabaseError(error, "Unable to load that profile.");
  const photo = (data as { photo: string | null } | null)?.photo || "";
  if (!isDataUrl(photo)) return { converted: 0, ok: true };
  if (!decodeImageDataUrl(photo)) return { converted: 0, ok: false };

  const fresh = await uploadDataUrl(db, PHOTO_BUCKET, userId, photo);
  const { data: replaced, error: writeError } = await db.rpc("replace_profile_photo", {
    p_user_id: userId,
    p_old: photo,
    p_new: fresh.url,
  });
  if (!writeError && replaced === true) return { converted: 1, ok: true };

  // Not saved (photo changed meanwhile), or unknown: only remove the upload if it isn't in use.
  const { data: after, error: readError } = await db
    .from("profiles")
    .select("photo:data->>photoUrl")
    .eq("id", userId)
    .maybeSingle();
  if (!readError && (after as { photo: string | null } | null)?.photo !== fresh.url) {
    await removePaths(db, PHOTO_BUCKET, [fresh.path]);
  }
  if (writeError) console.error("[api] photo backfill write failed", writeError.message);
  return { converted: 0, ok: !writeError };
}

/** No new user is started after this, so a batch ends well inside the route's maxDuration. */
export const BACKFILL_BUDGET_MS = 30_000;

/**
 * One batch of the backfill. Idempotent: converted users are no longer
 * candidates. Stops early (with a cursor) when the time budget is used up.
 */
export async function backfillImages(
  db: SupabaseClient,
  after: string | null,
  limit: number,
  budgetMs = BACKFILL_BUDGET_MS,
): Promise<BackfillResult> {
  const startedAt = Date.now();
  const { data, error } = await db.rpc("image_backfill_candidates", { p_after: after, p_limit: limit });
  if (error) throw fromDatabaseError(error, "Unable to find images to migrate.");
  const raw = (data || {}) as { users?: unknown; remaining?: unknown };
  const users = (Array.isArray(raw.users) ? raw.users : []).filter((id): id is string => typeof id === "string");
  const total = typeof raw.remaining === "number" ? raw.remaining : Number(raw.remaining ?? 0);

  const result: BackfillResult = {
    users: 0,
    coversConverted: 0,
    photosConverted: 0,
    failed: 0,
    remaining: 0,
    nextCursor: null,
  };
  for (const userId of users) {
    if (result.users > 0 && Date.now() - startedAt > budgetMs) break;
    result.users += 1;
    let ok = true;
    try {
      const covers = await backfillLibrary(db, userId);
      result.coversConverted += covers.converted;
      ok &&= covers.ok;
    } catch (error) {
      // read_only, conflict, upload failure: retried on the next pass.
      ok = false;
      if (!(error instanceof ApiError) || error.status >= 500) {
        console.error("[api] cover backfill failed", (error as Error)?.message);
      }
    }
    try {
      const photo = await backfillPhoto(db, userId);
      result.photosConverted += photo.converted;
      ok &&= photo.ok;
    } catch (error) {
      ok = false;
      console.error("[api] photo backfill failed", (error as Error)?.message);
    }
    if (!ok) result.failed += 1;
  }
  result.remaining = Math.max(0, total - result.users);
  result.nextCursor = result.remaining > 0 && result.users > 0 ? users[result.users - 1] : null;
  return result;
}

// ---------------------------------------------------------------------------
// Sweeper: deletes objects no library or profile uses any more.
// ---------------------------------------------------------------------------

/** Objects younger than this are never deleted, so the sweeper can't race a save in progress. */
export const SWEEP_GRACE_MS = 60 * 60 * 1000;
const MAX_DELETES_PER_RUN = 10_000;

export interface SweepResult {
  objects: number;
  referenced: number;
  /** Unused, but younger than the grace period. */
  tooNew: number;
  deleted: number;
  /** Unused objects left for the next run (delete cap or a failed delete). */
  remaining: number;
}

/**
 * Paths each bucket's rows point at. A path only counts when it's in the
 * row owner's own folder, so a user can't keep someone else's file alive by
 * pasting its URL into their own row. Host-agnostic on purpose: a changed
 * Supabase URL can never make every file look unused.
 */
async function loadReferences(db: SupabaseClient): Promise<Map<ImageBucket, Set<string>>> {
  const refs = new Map<ImageBucket, Set<string>>(IMAGE_BUCKETS.map((bucket) => [bucket, new Set<string>()]));
  // One jsonb value (not rows), so no row cap or paging can drop a reference.
  const { data, error } = await db.rpc("storage_image_refs");
  // Any error aborts the whole run before anything is deleted.
  if (error) throw fromDatabaseError(error, "Unable to load image references.");
  if (!Array.isArray(data)) throw new ApiError("internal_error", "Unable to load image references.");
  for (const row of data as unknown[]) {
    if (!Array.isArray(row)) continue;
    const [bucket, owner, url] = row as unknown[];
    const set = refs.get(bucket as ImageBucket);
    if (!set || typeof owner !== "string" || typeof url !== "string") continue;
    const path = referencedPath(url, bucket as ImageBucket);
    if (path && path.startsWith(`${owner}/`)) set.add(path);
  }
  return refs;
}

async function listBucket(db: SupabaseClient, bucket: ImageBucket): Promise<StoredObject[]> {
  const root = await listFolder(db, bucket, "");
  const objects = [...root.files];
  for (const folder of root.folders) {
    objects.push(...(await listFolder(db, bucket, folder)).files);
  }
  return objects;
}

export async function sweepUnusedImages(db: SupabaseClient, now = Date.now()): Promise<SweepResult> {
  // Objects first, references second: an object listed here that a row
  // starts using afterwards is then seen as referenced.
  const objects = new Map<ImageBucket, StoredObject[]>();
  for (const bucket of IMAGE_BUCKETS) objects.set(bucket, await listBucket(db, bucket));
  const refs = await loadReferences(db);

  const result: SweepResult = { objects: 0, referenced: 0, tooNew: 0, deleted: 0, remaining: 0 };
  let budget = MAX_DELETES_PER_RUN;
  for (const bucket of IMAGE_BUCKETS) {
    const used = refs.get(bucket)!;
    const unused: string[] = [];
    for (const object of objects.get(bucket)!) {
      result.objects += 1;
      if (used.has(object.path)) result.referenced += 1;
      else if (object.createdAt === null || now - object.createdAt < SWEEP_GRACE_MS) result.tooNew += 1;
      else unused.push(object.path);
    }
    const batch = unused.slice(0, budget);
    const deleted = batch.length > 0 ? await removePaths(db, bucket, batch) : 0;
    budget -= batch.length;
    result.deleted += deleted;
    result.remaining += unused.length - deleted;
  }
  return result;
}
