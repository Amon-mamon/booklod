import type { SupabaseClient } from "@supabase/supabase-js";
import type { BookRecord } from "../../../features/shared/types";
import { ApiError, bookLimitError, fromDatabaseError, readOnlyError } from "../http";
import { MAX_BOOKS } from "../validation";
import { getPlanForUser, type EffectivePlan } from "./profile";
import {
  COVER_BUCKET,
  MAX_UPLOADS_PER_REQUEST,
  canonicalOwnUrl,
  isDataUrl,
  isWebpDataUrl,
  onStorageHost,
  ownStoragePath,
  referencedPath,
  removePaths,
  uploadDataUrl,
} from "./storage";

export interface LibrarySnapshot {
  books: BookRecord[];
  revision: number;
}

export async function loadLibrary(supabase: SupabaseClient, userId: string): Promise<LibrarySnapshot> {
  const { data, error } = await supabase
    .from("libraries")
    .select("books, revision")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw fromDatabaseError(error, "Unable to load your library.");
  return {
    books: (data?.books as BookRecord[] | undefined) || [],
    revision: Number(data?.revision ?? 0),
  };
}

/** Saves with optimistic concurrency. Returns null when the revision is stale. */
export async function saveLibrary(
  supabase: SupabaseClient,
  userId: string,
  books: BookRecord[],
  expectedRevision: number,
): Promise<number | null> {
  const { data, error } = await supabase.rpc("save_library_snapshot", {
    p_user_id: userId,
    p_expected_revision: expectedRevision,
    p_books: books,
  });

  if (error) throw fromDatabaseError(error, "Unable to save your library.");
  if (data === null) return null;
  if (typeof data !== "number" || !Number.isSafeInteger(data)) {
    throw new ApiError("internal_error", "The library save returned an invalid revision.");
  }
  return data;
}

const MAX_ATTEMPTS = 3;

/**
 * Friendly pre-check of Read-Only Mode and the plan's book limit, so the API
 * can answer read_only / book_limit_reached before writing. The database
 * (save_library_snapshot) enforces the same rules again; null = unknown plan,
 * leave it to the database.
 */
export function assertCanWrite(plan: EffectivePlan | null, oldCount: number, newCount: number) {
  if (!plan) return;
  if (plan.readOnly) throw readOnlyError();
  // Over the limit (e.g. after a refund) only growth is blocked; edits and deletes still work.
  if (newCount > plan.bookLimit && newCount > oldCount) throw bookLimitError(plan.bookLimit);
}

// ---------------------------------------------------------------------------
// Cover images. Incoming data URLs are uploaded to Storage once, before the
// save. After a save commits, every own Storage cover the old snapshot used
// and the new one doesn't is deleted (one set difference over the whole
// library: replaced, removed or switched covers, deleted books, PUT /library).
// Nothing is deleted before the save commits.
// ---------------------------------------------------------------------------

const UPLOADS_AT_ONCE = 4;

interface PreparedCovers {
  /** Data URL (or non-canonical own URL) -> canonical public URL to save instead. */
  urls: Map<string, string>;
  /** Paths uploaded by this request. */
  fresh: string[];
}

/** Own Storage cover paths in a snapshot: the only ones that may ever be deleted. */
function ownCoverPaths(books: BookRecord[], userId: string): Set<string> {
  const paths = new Set<string>();
  for (const book of books) {
    const path = ownStoragePath(book.coverUrl, COVER_BUCKET, userId);
    if (path) paths.add(path);
  }
  return paths;
}

/** Every cover path a snapshot still points at (lenient: keeps files, never deletes them). */
function referencedCoverPaths(books: BookRecord[]): Set<string> {
  const paths = new Set<string>();
  for (const book of books) {
    const path = referencedPath(book.coverUrl, COVER_BUCKET);
    if (path) paths.add(path);
  }
  return paths;
}

/**
 * Rejects Storage URLs that aren't this user's own covers (another user's
 * object, the photos bucket, a made-up path) and rewrites own ones to their
 * canonical form. Then uploads each distinct data URL once (at most
 * MAX_UPLOADS_PER_REQUEST). On any upload failure the ones already uploaded
 * are removed.
 */
async function prepareCovers(db: SupabaseClient, userId: string, incoming: BookRecord[]): Promise<PreparedCovers> {
  const prepared: PreparedCovers = { urls: new Map(), fresh: [] };
  const pending = new Set<string>();
  for (const book of incoming) {
    const cover = book.coverUrl;
    if (!cover) continue;
    if (isWebpDataUrl(cover)) {
      // Never uploaded: only allowed unchanged, checked per save by assertLegacyImages.
      continue;
    } else if (isDataUrl(cover)) {
      pending.add(cover);
    } else if (onStorageHost(cover)) {
      const canonical = canonicalOwnUrl(cover, COVER_BUCKET, userId);
      if (!canonical) throw new ApiError("bad_request", "\"coverUrl\" must be one of your own uploaded covers.");
      if (canonical !== cover) prepared.urls.set(cover, canonical);
    }
  }
  if (pending.size > MAX_UPLOADS_PER_REQUEST) {
    throw new ApiError(
      "bad_request",
      `At most ${MAX_UPLOADS_PER_REQUEST} new cover images can be uploaded at once. Save the rest in another request.`,
    );
  }
  if (pending.size === 0) return prepared;

  const queue = [...pending];
  let failure: unknown = null;
  await Promise.all(
    Array.from({ length: Math.min(UPLOADS_AT_ONCE, queue.length) }, async () => {
      while (queue.length > 0 && failure === null) {
        const dataUrl = queue.shift()!;
        try {
          const { url, path } = await uploadDataUrl(db, COVER_BUCKET, userId, dataUrl);
          prepared.fresh.push(path);
          prepared.urls.set(dataUrl, url);
        } catch (error) {
          failure ??= error;
        }
      }
    }),
  );
  if (failure !== null) {
    await removePaths(db, COVER_BUCKET, prepared.fresh);
    throw failure;
  }
  return prepared;
}

function withUploadedCovers(books: BookRecord[], prepared: PreparedCovers): BookRecord[] {
  if (prepared.urls.size === 0) return books;
  return books.map((book) => {
    const url = book.coverUrl ? prepared.urls.get(book.coverUrl) : undefined;
    return url ? { ...book, coverUrl: url } : book;
  });
}

/**
 * A save may only point at own covers the library already uses, or at ones
 * this request just uploaded. Stops a stale client from bringing back a cover
 * that was already deleted (it would show as a broken image).
 */
function assertKnownCovers(current: BookRecord[], next: BookRecord[], userId: string, fresh: string[]) {
  const known = ownCoverPaths(current, userId);
  for (const path of fresh) known.add(path);
  for (const path of ownCoverPaths(next, userId)) {
    if (!known.has(path)) {
      throw new ApiError("conflict", "That cover image was changed on another device. Reload and try again.");
    }
  }
}

/**
 * A WebP data URL (old data; new WebP images are refused because the recap
 * can't draw them) may only be saved byte-identical to the cover the same book
 * already has, so libraries holding one keep saving.
 */
function assertLegacyImages(current: BookRecord[], next: BookRecord[]) {
  const stored = new Map(current.map((book) => [book.id, book.coverUrl]));
  for (const book of next) {
    if (isWebpDataUrl(book.coverUrl) && stored.get(book.id) !== book.coverUrl) {
      throw new ApiError("bad_request", "Images must be JPEG or PNG files of at most 1 MB.");
    }
  }
}

/**
 * After a committed save: deletes the user's own covers the new snapshot no
 * longer uses, including uploads from this request that ended up unused.
 */
async function removeUnusedCovers(
  db: SupabaseClient,
  userId: string,
  before: BookRecord[],
  after: BookRecord[],
  fresh: string[],
) {
  const keep = referencedCoverPaths(after);
  const unused = [...ownCoverPaths(before, userId), ...fresh].filter((path) => !keep.has(path));
  if (unused.length > 0) await removePaths(db, COVER_BUCKET, unused);
}

/**
 * After a failed save. The save may still have committed (e.g. a timeout),
 * so the fresh uploads are only removed when the library doesn't use them.
 * If that can't be checked, they are left for the storage-cleanup sweeper.
 */
async function discardUploads(db: SupabaseClient, userId: string, fresh: string[]) {
  if (fresh.length === 0) return;
  try {
    const { books } = await loadLibrary(db, userId);
    const keep = referencedCoverPaths(books);
    await removePaths(
      db,
      COVER_BUCKET,
      fresh.filter((path) => !keep.has(path)),
    );
  } catch (error) {
    console.error("[api] cover cleanup skipped", (error as Error)?.message);
  }
}

/** Full-library replace (PUT /library) with the same checks as mutateLibrary. Null when the revision is stale. */
export async function replaceLibrary(
  supabase: SupabaseClient,
  userId: string,
  books: BookRecord[],
  expectedRevision: number,
): Promise<LibrarySnapshot | null> {
  const plan = await getPlanForUser(supabase, userId);
  if (plan?.readOnly) throw readOnlyError();
  const current = await loadLibrary(supabase, userId);
  if (current.revision !== expectedRevision) return null;
  assertCanWrite(plan, current.books.length, books.length);

  const prepared = await prepareCovers(supabase, userId, books);
  const next = withUploadedCovers(books, prepared);
  let revision: number | null = null;
  try {
    assertKnownCovers(current.books, next, userId, prepared.fresh);
    assertLegacyImages(current.books, next);
    revision = await saveLibrary(supabase, userId, next, expectedRevision);
  } catch (error) {
    await discardUploads(supabase, userId, prepared.fresh);
    throw error;
  }
  if (revision === null) {
    await discardUploads(supabase, userId, prepared.fresh);
    return null;
  }
  await removeUnusedCovers(supabase, userId, current.books, next, prepared.fresh);
  return { books: next, revision };
}

/**
 * Applies a single-book operation to the latest library snapshot. Because the
 * operation is re-applied to freshly loaded data on a revision conflict, other
 * sessions' edits to *other* books are never lost.
 *
 * `incoming` are the books the operation writes (from the request): their
 * data-URL covers are uploaded once, before the first attempt, and replaced
 * by the Storage URL in the saved snapshot. Read the saved book back from the
 * returned `books`.
 */
export async function mutateLibrary(
  supabase: SupabaseClient,
  userId: string,
  operation: (books: BookRecord[]) => BookRecord[],
  incoming: BookRecord[] = [],
): Promise<LibrarySnapshot> {
  const plan = await getPlanForUser(supabase, userId);
  if (plan?.readOnly) throw readOnlyError();
  const prepared = await prepareCovers(supabase, userId, incoming);
  try {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const current = await loadLibrary(supabase, userId);
      const next = withUploadedCovers(operation(current.books), prepared);
      assertCanWrite(plan, current.books.length, next.length);
      assertKnownCovers(current.books, next, userId, prepared.fresh);
      assertLegacyImages(current.books, next);
      const revision = await saveLibrary(supabase, userId, next, current.revision);
      if (revision !== null) {
        // Diffed against the snapshot this attempt actually replaced.
        await removeUnusedCovers(supabase, userId, current.books, next, prepared.fresh);
        return { books: next, revision };
      }
    }
  } catch (error) {
    await discardUploads(supabase, userId, prepared.fresh);
    throw error;
  }
  await discardUploads(supabase, userId, prepared.fresh);
  throw new ApiError("conflict", "Your library is receiving frequent updates. Wait a moment and try again.");
}

export function findBook(books: BookRecord[], id: string): BookRecord {
  const book = books.find((b) => b.id === id);
  if (!book) throw new ApiError("not_found", "Book not found.");
  return book;
}

export function addBookOp(book: BookRecord) {
  return (books: BookRecord[]) => {
    if (books.some((b) => b.id === book.id)) {
      throw new ApiError("conflict", "A book with this id already exists.");
    }
    if (books.length >= MAX_BOOKS) {
      throw new ApiError("bad_request", `A library can hold at most ${MAX_BOOKS} books.`);
    }
    return [book, ...books];
  };
}

export function replaceBookOp(book: BookRecord) {
  return (books: BookRecord[]) => {
    const existing = findBook(books, book.id);
    const merged = { ...book, createdAt: existing.createdAt ?? book.createdAt };
    return books.map((b) => (b.id === book.id ? merged : b));
  };
}

export function deleteBookOp(id: string) {
  return (books: BookRecord[]) => {
    findBook(books, id);
    return books.filter((b) => b.id !== id);
  };
}
