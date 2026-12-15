import { BOOK_CATEGORIES, EBOOK_SOURCES } from "../../features/shared/types";
import type { BookRecord, BooklodProfile } from "../../features/shared/types";
import { ApiError } from "./http";

// "Kindle" is no longer selectable but stays valid so existing books still save.
const FORMATS = ["Physical", "E-book", "Kindle"] as const;
const READING = ["toread", "reading", "done"] as const;
const OWNERSHIP = ["have", "lent", "given", "none", ""] as const;
const CATEGORIES = [...BOOK_CATEGORIES, ""] as const;
const EBOOK_SOURCE_TYPES = [...EBOOK_SOURCES.map((s) => s.value), ""] as const;
export const PLAN_ID_PATTERN = /^[a-z0-9_-]{2,40}$/;

const SHORT_TEXT = 500;
const LONG_TEXT = 4000;
// Clients send new covers/photos as compressed data URLs (~235KB target). The
// API uploads them to Supabase Storage and saves only the public URL
// (lib/api/services/storage.ts), where Storage URLs are also checked to be
// the user's own: this file only knows the host.
const MAX_IMAGE_CHARS = 400 * 1024;

const SHORT_TEXT_FIELDS = [
  "subtitle",
  "author",
  "ebookSourceReference",
  "ownershipDetail",
  "publisher",
  "edition",
  "editionFormat",
  "pubDate",
  "isbn",
  "isbn10",
  "isbn13",
  "language",
  "externalSource",
  "externalId",
] as const;
const LONG_TEXT_FIELDS = ["review", "notes", "description"] as const;
const DATE_FIELDS = ["startDate", "endDate"] as const;
const NUMBER_OR_EMPTY_FIELDS = ["lastPageRead", "pageCount"] as const;

export const MAX_BOOKS = 5000;
export const BOOK_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bad(message: string): never {
  throw new ApiError("bad_request", message);
}

function optionalString(input: Record<string, unknown>, key: string, max: number): string | undefined {
  const value = input[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") bad(`"${key}" must be a string.`);
  if (value.length > max) bad(`"${key}" must be at most ${max} characters.`);
  return value;
}

function optionalEnum<T extends string>(
  input: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = input[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    bad(`"${key}" must be one of: ${allowed.filter(Boolean).join(", ")}.`);
  }
  return value as T;
}

function optionalNumberOrEmpty(input: Record<string, unknown>, key: string): number | string | undefined {
  const value = input[key];
  if (value === undefined || value === null || value === "") return value === "" ? "" : undefined;
  const num = typeof value === "string" ? Number(value) : value;
  if (typeof num !== "number" || !Number.isFinite(num) || num < 0 || num > 1_000_000) {
    bad(`"${key}" must be a non-negative number.`);
  }
  return Math.floor(num);
}

// Remote images are limited to hosts the app itself produces, so a stored
// URL can't be used as a tracking pixel on a shared shelf or profile.
const STATIC_IMAGE_HOSTS = ["covers.openlibrary.org"];
const IMAGE_HOST_SUFFIXES = [".googleusercontent.com"];

export function allowedImageHost(host: string): boolean {
  const supabaseHost = (() => {
    try {
      return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").host;
    } catch {
      return "";
    }
  })();
  return (
    STATIC_IMAGE_HOSTS.includes(host) ||
    IMAGE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix)) ||
    (supabaseHost !== "" && host === supabaseHost)
  );
}

function optionalImage(input: Record<string, unknown>, key: string): string | undefined {
  const value = optionalString(input, key, MAX_IMAGE_CHARS);
  if (value === undefined || value === "") return value;
  // WebP passes here only so an old, already stored WebP can be sent back unchanged:
  // the services refuse any WebP that isn't byte-identical to the stored value, and
  // the upload re-checks the real bytes (JPEG/PNG only; the recap can't draw WebP).
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(value)) return value;
  let url: URL | null = null;
  try {
    url = new URL(value);
  } catch {
    url = null;
  }
  if (!url || url.protocol !== "https:" || url.username || url.password || !allowedImageHost(url.host)) {
    bad(`"${key}" must be a base64 image or an image from Open Library, Google or this app's storage.`);
  }
  return value;
}

export function isValidBookId(id: string) {
  return BOOK_ID_PATTERN.test(id);
}

export function generateBookId() {
  return "b_" + crypto.randomUUID().replace(/-/g, "");
}

/**
 * Validates a book payload and returns a clean BookRecord containing only
 * known fields. `id` is taken from the route (update) or generated (create).
 */
export function parseBook(input: unknown, id: string, createdAt?: number): BookRecord {
  if (!isRecord(input)) bad("Request body must contain a \"book\" object.");

  const title = optionalString(input, "title", SHORT_TEXT)?.trim();
  if (!title) bad("\"title\" is required.");

  const format = optionalEnum(input, "format", FORMATS) ?? "Physical";
  const book: BookRecord = {
    id,
    title,
    format,
    readingStatus: optionalEnum(input, "readingStatus", READING) ?? "toread",
    ownershipStatus:
      format === "Physical" ? (optionalEnum(input, "ownershipStatus", OWNERSHIP) ?? "have") : "",
  };

  const category = optionalEnum(input, "category", CATEGORIES);
  if (category !== undefined) book.category = category;
  // Ebook source fields are kept even when the format isn't E-book, so switching
  // format back restores them.
  const ebookSourceType = optionalEnum(input, "ebookSourceType", EBOOK_SOURCE_TYPES);
  if (ebookSourceType !== undefined) book.ebookSourceType = ebookSourceType;

  for (const key of SHORT_TEXT_FIELDS) {
    const value = optionalString(input, key, SHORT_TEXT);
    if (value !== undefined) book[key] = value.trim();
  }
  for (const key of LONG_TEXT_FIELDS) {
    const value = optionalString(input, key, LONG_TEXT);
    if (value !== undefined) book[key] = value;
  }
  for (const key of DATE_FIELDS) {
    const value = optionalString(input, key, 10);
    if (value !== undefined && value !== "" && !ISO_DATE.test(value)) bad(`"${key}" must be YYYY-MM-DD.`);
    if (value !== undefined) book[key] = value;
  }
  for (const key of NUMBER_OR_EMPTY_FIELDS) {
    const value = optionalNumberOrEmpty(input, key);
    if (value !== undefined) book[key] = value;
  }
  const coverUrl = optionalImage(input, "coverUrl");
  if (coverUrl !== undefined) book.coverUrl = coverUrl;

  if (format !== "Physical") book.ownershipDetail = "";
  book.createdAt = createdAt ?? Date.now();
  return book;
}

/**
 * Single-book saves (create/update) must name an ebook source for E-books.
 * Not applied to whole-library replaces, so existing E-books without a source
 * still round-trip.
 */
export function requireEbookSource(book: BookRecord): BookRecord {
  if (book.format === "E-book" && !book.ebookSourceType) {
    bad("\"ebookSourceType\" is required for E-books.");
  }
  return book;
}

export type ProfilePatch = Partial<Pick<BooklodProfile, "name" | "photoUrl">> & {
  notifications?: Partial<BooklodProfile["notifications"]>;
  /** Only ever `true`: the user skipped the one-time name screen. */
  namePromptDone?: true;
};

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 40;
// Control characters, line/paragraph separators, unpaired surrogates, Hangul
// fillers (render blank) and every invisible format character (bidi marks and
// overrides, zero-width spaces, BOM), except the zero-width joiner and tag
// characters that emoji sequences need.
const DISPLAY_NAME_FORBIDDEN =
  /[\p{Cc}\p{Cs}\u2028\u2029\u115F\u1160\u3164\uFFA0]|(?![\u200D\u{E0020}-\u{E007F}])\p{Cf}/u;
// A name must show something: at least one letter, digit or emoji.
const DISPLAY_NAME_VISIBLE = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;

/**
 * Names are chosen like usernames (e.g. vince.david): a new or edited name
 * can't contain spaces. Only checked on save (parseProfilePatch), so names
 * that already have spaces, like a Google full name, still display.
 */
export const NAME_SPACE_ERROR = "Your name can't contain spaces. Try something like vince.david.";

/**
 * Validates a display name (already trimmed). Returns the error message, or
 * null when it's fine. Shown to other readers in Afterword, so no emails.
 */
export function displayNameError(name: string): string | null {
  // Counted in code points, like char_length in Postgres.
  const length = Array.from(name).length;
  if (length < DISPLAY_NAME_MIN || length > DISPLAY_NAME_MAX) {
    return `Your name must be ${DISPLAY_NAME_MIN}-${DISPLAY_NAME_MAX} characters.`;
  }
  if (name.includes("@")) return "Your name can't contain \"@\". Use a name, not an email address.";
  if (DISPLAY_NAME_FORBIDDEN.test(name) || !DISPLAY_NAME_VISIBLE.test(name)) {
    return "Your name contains characters that aren't allowed.";
  }
  return null;
}

/**
 * Only user-editable profile fields are accepted. Share state uses /share.
 * The plan is server-owned (store purchases via /billing/sync), so a "plan"
 * field is rejected outright instead of being silently ignored.
 */
export function parseProfilePatch(input: unknown): ProfilePatch {
  if (!isRecord(input)) bad("Request body must be a JSON object.");
  if (input.plan !== undefined) {
    bad("\"plan\" can't be changed here. Plans are purchased in the Booklod app.");
  }
  const patch: ProfilePatch = {};

  if (input.name !== undefined) {
    if (typeof input.name !== "string") bad("\"name\" must be a string.");
    if (input.name.length > 200) bad(`Your name must be ${DISPLAY_NAME_MIN}-${DISPLAY_NAME_MAX} characters.`);
    const name = input.name.trim();
    const error = displayNameError(name) || (/\s/.test(name) ? NAME_SPACE_ERROR : null);
    if (error) bad(error);
    patch.name = name;
  }

  // Server-owned flag; the client may only mark the name screen as skipped.
  if (input.namePromptDone !== undefined) {
    if (input.namePromptDone !== true) bad("\"namePromptDone\" can only be set to true.");
    patch.namePromptDone = true;
  }

  const photoUrl = optionalImage(input, "photoUrl");
  if (photoUrl !== undefined) patch.photoUrl = photoUrl;

  if (input.notifications !== undefined) {
    if (!isRecord(input.notifications)) bad("\"notifications\" must be an object.");
    const notifications: ProfilePatch["notifications"] = {};
    for (const key of ["readingReminders", "bookUpdates", "productUpdates"] as const) {
      const value = input.notifications[key];
      if (value === undefined) continue;
      if (typeof value !== "boolean") bad(`"notifications.${key}" must be a boolean.`);
      notifications[key] = value;
    }
    patch.notifications = notifications;
  }

  if (Object.keys(patch).length === 0) {
    bad("Nothing to update. Allowed fields: name, namePromptDone, photoUrl, notifications.");
  }
  return patch;
}

export const REPORT_KINDS = ["bug", "idea", "other", "post"] as const;
/** Why a reader reports an Afterword post. The label is stored as the report's message. */
export const POST_REPORT_REASONS = {
  spam: "Spam or advertising",
  harassment: "Harassment or hate",
  inappropriate: "Inappropriate content",
  other: "Something else",
} as const;
type PostReportReason = keyof typeof POST_REPORT_REASONS;
export const REPORT_PLATFORMS = ["web", "ios", "android"] as const;
const REPORT_MESSAGE_MIN = 10;
const REPORT_MESSAGE_MAX = 2000;
const REPORT_APP_VERSION_MAX = 40;
// NUL and unpaired surrogates: valid in JSON, but Postgres can't store them.
const UNSTORABLE_TEXT = /[\u0000\p{Surrogate}]/u;

export interface ReportInput {
  kind: (typeof REPORT_KINDS)[number];
  message: string;
  platform: (typeof REPORT_PLATFORMS)[number];
  appVersion: string | null;
  /** The reported Afterword post. Only when kind is "post". */
  postId?: string;
}

/** Limits match the CHECK constraints on public.reports. The sender is never read from the body. */
export function parseReport(input: unknown): ReportInput {
  if (!isRecord(input)) bad("Request body must contain a \"report\" object.");

  const kind = optionalEnum(input, "kind", REPORT_KINDS);
  if (!kind) bad("\"kind\" is required.");
  const platform = optionalEnum(input, "platform", REPORT_PLATFORMS);
  if (!platform) bad("\"platform\" is required.");
  const appVersion = optionalString(input, "appVersion", REPORT_APP_VERSION_MAX)?.trim() || null;
  if (appVersion && UNSTORABLE_TEXT.test(appVersion)) bad("\"appVersion\" contains invalid characters.");

  if (kind === "post") {
    const { postId } = input;
    if (typeof postId !== "string" || !isUuid(postId)) bad("\"postId\" must be a post id.");
    const reason = optionalEnum(input, "reason", Object.keys(POST_REPORT_REASONS) as PostReportReason[]);
    if (!reason) bad("\"reason\" is required.");
    return { kind, message: POST_REPORT_REASONS[reason], platform, appVersion, postId: postId.toLowerCase() };
  }

  if (typeof input.message !== "string") bad("\"message\" must be a string.");
  const message = input.message.trim();
  // Counted in code points, like char_length in Postgres (an emoji is 1, not 2).
  const length = Array.from(message).length;
  if (length < REPORT_MESSAGE_MIN || length > REPORT_MESSAGE_MAX) {
    bad(`"message" must be ${REPORT_MESSAGE_MIN}-${REPORT_MESSAGE_MAX} characters.`);
  }
  if (UNSTORABLE_TEXT.test(message)) bad("\"message\" contains invalid characters.");

  return { kind, message, platform, appVersion };
}

export function parseLibraryReplace(input: unknown): { books: BookRecord[]; expectedRevision: number } {
  if (!isRecord(input)) bad("Request body must be a JSON object.");
  const { books, expectedRevision } = input;
  if (!Array.isArray(books)) bad("\"books\" must be an array.");
  if (books.length > MAX_BOOKS) bad(`A library can hold at most ${MAX_BOOKS} books.`);
  if (typeof expectedRevision !== "number" || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    bad("\"expectedRevision\" must be a non-negative integer.");
  }
  const seen = new Set<string>();
  const parsed = books.map((raw, index) => {
    const id = isRecord(raw) && typeof raw.id === "string" ? raw.id : "";
    if (!isValidBookId(id)) bad(`books[${index}].id is missing or invalid.`);
    if (seen.has(id)) bad(`books[${index}].id is duplicated.`);
    seen.add(id);
    const createdAt = isRecord(raw) && typeof raw.createdAt === "number" ? raw.createdAt : undefined;
    return parseBook(raw, id, createdAt);
  });
  return { books: parsed, expectedRevision };
}

export function parseYear(value: string | null): number {
  if (!value) return new Date().getFullYear();
  const year = Number(value);
  if (!Number.isInteger(year) || year < 1900 || year > 3000) bad("\"year\" must be a 4-digit year.");
  return year;
}

/** IANA time zone, so "today" is the user's day. Falls back to UTC when it's missing. */
export function parseTimeZone(value: string | null): string {
  if (!value) return "UTC";
  if (value.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(value)) bad("\"tz\" must be an IANA time zone.");
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    bad("\"tz\" must be an IANA time zone.");
  }
}

export function parseSlideIndex(value: string): number {
  if (!/^[1-5]$/.test(value)) throw new ApiError("not_found", "Slide not found.");
  return Number(value);
}

export const SHARE_CODE_PATTERN = /^[A-Fa-f0-9]{32}$/;

// ---------------------------------------------------------------------------
// RevenueCat webhook. The payload is only a trigger: entitlements are always
// re-read from the RevenueCat REST API, so only ids are taken from it.
// ---------------------------------------------------------------------------
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const STORE_TRANSACTION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,200}$/;
const STORE_PRODUCT_ID_PATTERN = /^[A-Za-z0-9._:-]{1,200}$/;
const MAX_TRANSFER_IDS = 10;
const MAX_ALIASES = 20;

export interface RevenueCatWebhookEvent {
  type: string;
  /**
   * Lower-cased Supabase user id: app_user_id, else original_app_user_id,
   * else the first UUID in aliases (e.g. an event attributed to an anonymous
   * RevenueCat id before logIn). null when none is a UUID.
   */
  appUserId: string | null;
  productId: string | null;
  transactionId: string | null;
  /** TRANSFER events: UUID user ids on both sides (others dropped). */
  transferUserIds: string[];
}

function uuidOrNull(value: unknown): string | null {
  return typeof value === "string" && UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}

function matchOrNull(value: unknown, pattern: RegExp): string | null {
  return typeof value === "string" && pattern.test(value) ? value : null;
}

export function parseRevenueCatWebhook(input: unknown): RevenueCatWebhookEvent {
  if (!isRecord(input) || !isRecord(input.event)) bad("Expected a RevenueCat webhook body with an \"event\" object.");
  const event = input.event;
  const type = typeof event.type === "string" ? event.type.slice(0, 64).toUpperCase() : "";
  if (!/^[A-Z_]{1,64}$/.test(type)) bad("\"event.type\" is missing or invalid.");

  const transferUserIds: string[] = [];
  if (type === "TRANSFER") {
    for (const key of ["transferred_from", "transferred_to"] as const) {
      const list = event[key];
      if (!Array.isArray(list)) continue;
      for (const id of list.slice(0, MAX_TRANSFER_IDS)) {
        const uuid = uuidOrNull(id);
        if (uuid && !transferUserIds.includes(uuid)) transferUserIds.push(uuid);
      }
    }
  }

  return {
    type,
    appUserId:
      uuidOrNull(event.app_user_id) ??
      uuidOrNull(event.original_app_user_id) ??
      (Array.isArray(event.aliases) ? event.aliases.slice(0, MAX_ALIASES).map(uuidOrNull).find(Boolean) ?? null : null),
    productId: matchOrNull(event.product_id, STORE_PRODUCT_ID_PATTERN),
    transactionId: matchOrNull(event.transaction_id, STORE_TRANSACTION_ID_PATTERN),
    transferUserIds,
  };
}

// ---------------------------------------------------------------------------
// Afterword
// ---------------------------------------------------------------------------
export const AFTERWORD_POST_MAX = 4000;
export const AFTERWORD_COMMENT_MAX = 2000;
const WORK_KEY = /^\/works\/OL\d+W$/;
export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function requiredText(input: Record<string, unknown>, key: string, max: number, label: string): string {
  const value = optionalString(input, key, max)?.trim();
  if (!value) bad(`${label} is required.`);
  return value;
}

export interface AfterwordBookInput {
  key: string;
  title: string;
  author: string;
  coverId: number | null;
}

export function parseAfterwordBook(input: unknown): AfterwordBookInput {
  if (!isRecord(input)) bad("Select a book for your post.");
  const key = optionalString(input, "key", 40) || "";
  if (!WORK_KEY.test(key)) bad("\"book.key\" must be an Open Library work key like /works/OL123W.");
  const title = requiredText(input, "title", SHORT_TEXT, "\"book.title\"");
  const author = optionalString(input, "author", SHORT_TEXT)?.trim() || "";
  const rawCover = input.coverId;
  let coverId: number | null = null;
  if (rawCover !== undefined && rawCover !== null) {
    if (typeof rawCover !== "number" || !Number.isSafeInteger(rawCover) || rawCover <= 0) {
      bad("\"book.coverId\" must be a positive integer.");
    }
    coverId = rawCover;
  }
  return { key, title, author, coverId };
}

/** POST /afterword/posts body: { body, book }. Both are required. */
export function parseAfterwordPost(input: unknown): { body: string; book: AfterwordBookInput } {
  if (!isRecord(input)) bad("Request body must be a JSON object.");
  const body = requiredText(input, "body", AFTERWORD_POST_MAX, "Your thoughts");
  return { body, book: parseAfterwordBook(input.book) };
}

/** PATCH /afterword/posts/:id body: { body }. The book can't be changed. */
export function parseAfterwordPostPatch(input: unknown): { body: string } {
  if (!isRecord(input)) bad("Request body must be a JSON object.");
  return { body: requiredText(input, "body", AFTERWORD_POST_MAX, "Your thoughts") };
}

/** Comment or reply body: { body, parentId? }. parentId makes it a reply. */
export function parseAfterwordComment(input: unknown): { body: string; parentId: string | null } {
  if (!isRecord(input)) bad("Request body must be a JSON object.");
  const body = requiredText(input, "body", AFTERWORD_COMMENT_MAX, "Your comment");
  const parentId = input.parentId;
  if (parentId === undefined || parentId === null || parentId === "") return { body, parentId: null };
  if (typeof parentId !== "string" || !isUuid(parentId)) bad("\"parentId\" must be a comment id.");
  return { body, parentId };
}

export function parseAfterwordCommentPatch(input: unknown): { body: string } {
  if (!isRecord(input)) bad("Request body must be a JSON object.");
  return { body: requiredText(input, "body", AFTERWORD_COMMENT_MAX, "Your comment") };
}

// ---------------------------------------------------------------------------
// Automation: image backfill (POST /automation/migrate-images?after=&limit=)
// ---------------------------------------------------------------------------
// Small batches: one library can hold ~100 covers to upload.
export const IMAGE_BACKFILL_DEFAULT_LIMIT = 2;
export const IMAGE_BACKFILL_MAX_LIMIT = 20;

export function parseImageBackfillQuery(params: URLSearchParams): { after: string | null; limit: number } {
  const after = params.get("after");
  if (after !== null && after !== "" && !isUuid(after)) bad("\"after\" must be a user id.");
  const rawLimit = params.get("limit");
  let limit = IMAGE_BACKFILL_DEFAULT_LIMIT;
  if (rawLimit !== null && rawLimit !== "") {
    limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > IMAGE_BACKFILL_MAX_LIMIT) {
      bad(`"limit" must be a whole number from 1 to ${IMAGE_BACKFILL_MAX_LIMIT}.`);
    }
  }
  return { after: after ? after.toLowerCase() : null, limit };
}
