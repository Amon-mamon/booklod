import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "../http";
import { imageType, isUploadableType, type ImageType } from "../images";

// Uploaded covers and profile photos live in Supabase Storage (public
// buckets, see supabase/migrations/20261215000001_image_storage.sql).
// Clients still send base64 data URLs; the API uploads them here and saves
// only the public URL. Every function takes the service-role client, which
// bypasses Storage policies: paths are always built from, or checked
// against, the acting user's id.

export const COVER_BUCKET = "book-covers";
export const PHOTO_BUCKET = "profile-photos";
export const IMAGE_BUCKETS = [COVER_BUCKET, PHOTO_BUCKET] as const;
export type ImageBucket = (typeof IMAGE_BUCKETS)[number];

/** Same as the buckets' file_size_limit. Clients compress to ~235 KB. */
export const MAX_IMAGE_BYTES = 1024 * 1024;
// Object names are random and never reused, and a replaced cover gets a new
// URL, so covers can be cached for a year. Photos get an hour, so a deleted
// photo (e.g. account deletion) stops being served from caches soon.
const CACHE_SECONDS: Record<ImageBucket, string> = { [COVER_BUCKET]: "31536000", [PHOTO_BUCKET]: "3600" };
/** New data-URL images one request may upload (PUT /library can carry thousands). */
export const MAX_UPLOADS_PER_REQUEST = 20;
const REMOVE_CHUNK = 1000;
const LIST_PAGE = 1000;

// New uploads are JPEG or PNG only (the recap can't draw WebP). OBJECT_NAME
// still accepts .webp so any existing object can be deleted.
const DATA_URL = /^data:image\/(?:jpeg|jpg|png);base64,([A-Za-z0-9+/=]+)$/i;
const OBJECT_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)$/;

export function isDataUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("data:");
}

/**
 * True for a WebP data URL, by declared type or by its first bytes. New WebP
 * images are refused (the recap renderer can't draw them), but one that is
 * already stored may be sent back unchanged, so old data keeps saving: see
 * keptLegacyImage (library) and updateProfile. Only the first bytes are decoded.
 */
export function isWebpDataUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^data:image\/([a-z]+);base64,([A-Za-z0-9+/=]{16})/i.exec(value);
  if (!match) return false;
  return match[1].toLowerCase() === "webp" || imageType(Buffer.from(match[2], "base64"))?.ext === "webp";
}

/** Decoded bytes and real type of a data URL, or null when it isn't a JPEG/PNG within the size cap. */
export function decodeImageDataUrl(dataUrl: string): { bytes: Buffer; type: ImageType } | null {
  const match = DATA_URL.exec(dataUrl);
  if (!match) return null;
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
  const type = imageType(bytes);
  return isUploadableType(type) ? { bytes, type } : null;
}

function projectOrigin(): string | null {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").origin;
  } catch {
    return null;
  }
}

function publicPrefix(bucket: ImageBucket): string {
  return `/storage/v1/object/public/${bucket}/`;
}

export function publicUrl(bucket: ImageBucket, path: string): string {
  const origin = projectOrigin();
  if (!origin) throw new ApiError("server_misconfigured", "Supabase is not configured on the server.");
  return `${origin}${publicPrefix(bucket)}${path}`;
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** True when the URL is on this project's Supabase host (any path). */
export function onStorageHost(value: string): boolean {
  const url = parseUrl(value);
  const origin = projectOrigin();
  return Boolean(url && origin && url.origin === origin);
}

/**
 * The object path ("{userId}/{uuid}.{ext}") when `value` is this project's
 * public URL for `bucket` AND the object is in this user's folder; else null.
 * The only check that decides whether the API may delete an object.
 */
export function ownStoragePath(value: string | undefined | null, bucket: ImageBucket, userId: string): string | null {
  if (!value || !userId) return null;
  const url = parseUrl(value);
  const origin = projectOrigin();
  if (!url || !origin || url.origin !== origin) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  const prefix = publicPrefix(bucket);
  if (!url.pathname.startsWith(prefix)) return null;
  const path = url.pathname.slice(prefix.length);
  const [owner, name, ...rest] = path.split("/");
  if (rest.length > 0 || owner !== userId || !name || !OBJECT_NAME.test(name)) return null;
  return path;
}

/**
 * The canonical public URL (publicUrl form) of the user's own object, or null.
 * Saved instead of the raw input, so "/x/../", backslash or upper-case host
 * variants never reach the database.
 */
export function canonicalOwnUrl(value: string | undefined | null, bucket: ImageBucket, userId: string): string | null {
  const path = ownStoragePath(value, bucket, userId);
  return path ? publicUrl(bucket, path) : null;
}

/**
 * Any path in `bucket` that the URL points at, whatever the host. Only used
 * for the "still referenced" side, so being lenient can keep a file, never
 * delete one (e.g. if the Supabase URL ever changes to a custom domain).
 */
export function referencedPath(value: string | undefined | null, bucket: ImageBucket): string | null {
  if (!value || isDataUrl(value)) return null;
  const url = parseUrl(value);
  if (!url) return null;
  const prefix = publicPrefix(bucket);
  const at = url.pathname.indexOf(prefix);
  return at === -1 ? null : url.pathname.slice(at + prefix.length) || null;
}

/** Uploads a base64 image to `{userId}/{uuid}.{ext}` and returns its public URL. */
export async function uploadDataUrl(
  db: SupabaseClient,
  bucket: ImageBucket,
  userId: string,
  dataUrl: string,
): Promise<{ url: string; path: string }> {
  if (!userId || userId.includes("/")) throw new ApiError("internal_error", "Unable to save that image.");
  const image = decodeImageDataUrl(dataUrl);
  if (!image) {
    throw new ApiError("bad_request", "Images must be JPEG or PNG files of at most 1 MB.");
  }
  const path = `${userId}/${crypto.randomUUID()}.${image.type.ext}`;
  const url = publicUrl(bucket, path);
  const { error } = await db.storage.from(bucket).upload(path, image.bytes, {
    contentType: image.type.contentType,
    cacheControl: CACHE_SECONDS[bucket],
    upsert: false,
  });
  if (error) {
    console.error("[api] image upload failed", { bucket, error: error.message });
    throw new ApiError("upstream_error", "Unable to save that image. Please try again.");
  }
  return { url, path };
}

/**
 * Best-effort delete through the Storage API (never `delete from
 * storage.objects`, which leaves the file behind). Never throws: a failed
 * delete leaves an unused object for the storage-cleanup sweeper. Returns
 * how many paths were removed.
 */
export async function removePaths(db: SupabaseClient, bucket: ImageBucket, paths: Iterable<string>): Promise<number> {
  const unique = [...new Set(paths)].filter(Boolean);
  let removed = 0;
  for (let i = 0; i < unique.length; i += REMOVE_CHUNK) {
    const chunk = unique.slice(i, i + REMOVE_CHUNK);
    try {
      const { error } = await db.storage.from(bucket).remove(chunk);
      if (error) throw error;
      removed += chunk.length;
    } catch (error) {
      console.error("[api] image delete failed", { bucket, count: chunk.length, error: (error as Error)?.message });
    }
  }
  return removed;
}

export interface StoredObject {
  path: string;
  createdAt: number | null;
}

/** Lists one folder level of a bucket (files and sub-folders), every page. Throws on error. */
export async function listFolder(
  db: SupabaseClient,
  bucket: ImageBucket,
  prefix: string,
): Promise<{ files: StoredObject[]; folders: string[] }> {
  const files: StoredObject[] = [];
  const folders: string[] = [];
  // Advances by what came back and stops only on an empty page, so a smaller
  // server-side page cap can't hide objects.
  for (let offset = 0; ; ) {
    const { data, error } = await db.storage
      .from(bucket)
      .list(prefix, { limit: LIST_PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new ApiError("upstream_error", "Unable to list stored images.");
    const entries = data || [];
    if (entries.length === 0) return { files, folders };
    offset += entries.length;
    for (const entry of entries) {
      if (!entry.name) continue;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) {
        folders.push(path);
      } else {
        const created = Date.parse(entry.created_at || "");
        files.push({ path, createdAt: Number.isNaN(created) ? null : created });
      }
    }
  }
}

/**
 * Deletes every object in the user's folder in both buckets (account
 * deletion: the auth cascade doesn't reach Storage). Best effort: logs and
 * returns on failure, the sweeper removes leftovers once no row refers to them.
 */
export async function purgeUser(db: SupabaseClient, userId: string): Promise<number> {
  // An empty id would list the bucket root, so refuse anything that isn't one folder name.
  if (!userId || userId.includes("/")) return 0;
  let removed = 0;
  for (const bucket of IMAGE_BUCKETS) {
    try {
      const { files } = await listFolder(db, bucket, userId);
      removed += await removePaths(
        db,
        bucket,
        files.map((file) => file.path),
      );
    } catch (error) {
      console.error("[api] image purge failed", { bucket, error: (error as Error)?.message });
    }
  }
  return removed;
}
