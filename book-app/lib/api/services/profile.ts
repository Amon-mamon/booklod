import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { BooklodProfile } from "../../../features/shared/types";
import { createServiceClient, isServiceRoleConfigured } from "../auth";
import { ApiError, fromDatabaseError } from "../http";
import { DISPLAY_NAME_MAX, displayNameError, type ProfilePatch } from "../validation";
import { deleteRevenueCatSubscriber } from "./revenuecat";
import {
  PHOTO_BUCKET,
  isDataUrl,
  onStorageHost,
  ownStoragePath,
  publicUrl,
  purgeUser,
  removePaths,
  uploadDataUrl,
  isWebpDataUrl,
} from "./storage";

const DEFAULT_NOTIFICATIONS = {
  readingReminders: true,
  bookUpdates: true,
  productUpdates: false,
};

/** First letter of the name, else of the email (only the user sees this), else "B". */
export function initialOf(name: string, email?: string | null): string {
  return (Array.from(name.trim())[0] || Array.from(email || "")[0] || "B").toUpperCase();
}

/** Mirrors the default profile the web app creates on first sign-in. */
export function defaultProfile(user: User): BooklodProfile {
  const metadata = user.user_metadata || {};
  const provider = user.app_metadata?.provider || "email";
  const fullName = metadata.full_name || metadata.name;
  // OAuth full name (Google) if there is one, else the email prefix. Never the full email.
  // Both must pass the same rules as PATCH /me (sign-up metadata is user-controlled).
  // If neither does, the name stays empty and the name screen asks for one.
  const oauthName = typeof fullName === "string" ? fullName.trim() : "";
  const emailPrefix = Array.from((user.email || "").split("@")[0].trim()).slice(0, DISPLAY_NAME_MAX).join("");
  const name = [oauthName, emailPrefix].find((candidate) => candidate && !displayNameError(candidate)) || "";
  return withPlan(
    {
      name,
      namePromptDone: false,
      email: user.email || "",
      provider: provider === "google" ? "Google" : provider === "apple" ? "Apple" : "Email",
      avatarInitial: initialOf(name, user.email),
      photoUrl: metadata.avatar_url || "",
      notifications: DEFAULT_NOTIFICATIONS,
      shareEnabled: false,
      shareCode: "",
    },
    FALLBACK_PLAN,
  );
}

/** Server-owned plan fields, as returned by plan_for_user() / my_plan(). */
export type EffectivePlan = Pick<
  BooklodProfile,
  | "plan"
  | "planName"
  | "canShare"
  | "bookLimit"
  | "baseLimit"
  | "extraSlots"
  | "planStatus"
  | "readOnly"
  | "accessEndsAt"
  | "retentionEndsAt"
  | "willRenew"
  | "billingSource"
>;

const SERVER_OWNED_FIELDS = [
  "plan",
  "planName",
  "canShare",
  "bookLimit",
  "baseLimit",
  "extraSlots",
  "planStatus",
  "readOnly",
  "accessEndsAt",
  "retentionEndsAt",
  "willRenew",
  "billingSource",
] as const satisfies readonly (keyof EffectivePlan)[];

/** Only used when the database returns something unexpected; the database still enforces the real plan. */
const FALLBACK_PLAN: EffectivePlan = {
  plan: "free",
  planName: "Free",
  canShare: false,
  bookLimit: 5,
  baseLimit: 5,
  extraSlots: 0,
  planStatus: "active",
  readOnly: false,
  accessEndsAt: null,
  retentionEndsAt: null,
  willRenew: false,
  billingSource: "default",
};

/** The plan comes from public.subscriptions via my_plan(). profiles.data.plan is ignored. */
export async function getMyPlan(supabase: SupabaseClient): Promise<EffectivePlan> {
  const { data, error } = await supabase.rpc("my_plan");
  if (error) throw fromDatabaseError(error, "Unable to load your plan.");
  return toPlan(data);
}

/**
 * Same as getMyPlan for an explicit user, with the service-role client
 * (library writes, billing sync). Returns null if the user has no plan row
 * (deleted user); the database then refuses the write itself.
 */
export async function getPlanForUser(admin: SupabaseClient, userId: string): Promise<EffectivePlan | null> {
  const { data, error } = await admin.rpc("plan_for_user", { p_user_id: userId });
  if (error) throw fromDatabaseError(error, "Unable to load your plan.");
  return data ? toPlan(data) : null;
}

function int(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** Parses plan_for_user() output defensively into the profile's server-owned fields. */
export function toPlan(data: unknown): EffectivePlan {
  if (!data || typeof data !== "object" || Array.isArray(data)) return FALLBACK_PLAN;
  const raw = data as Record<string, unknown>;
  const plan = raw.id === "premium" ? "premium" : "free";
  const baseLimit = int(raw.baseLimit, plan === "premium" ? 100 : 5);
  return {
    plan,
    planName: typeof raw.name === "string" && raw.name ? raw.name : plan === "premium" ? "Booklod Premium" : "Free",
    canShare: raw.canShare === true,
    bookLimit: int(raw.bookLimit, baseLimit),
    baseLimit,
    extraSlots: int(raw.extraSlots, 0),
    planStatus: raw.planStatus === "canceled" || raw.planStatus === "expired" ? raw.planStatus : "active",
    readOnly: raw.readOnly === true,
    accessEndsAt: isoOrNull(raw.accessEndsAt),
    retentionEndsAt: isoOrNull(raw.retentionEndsAt),
    willRenew: raw.willRenew === true,
    billingSource: raw.billingSource === "admin" || raw.billingSource === "payment" ? raw.billingSource : "default",
  };
}

function withPlan<T extends object>(profile: T, plan: EffectivePlan): T & EffectivePlan {
  return { ...profile, ...plan };
}

/** Server-owned fields are never written back into profiles.data. */
function storable(profile: Partial<BooklodProfile>): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...profile };
  for (const key of SERVER_OWNED_FIELDS) delete rest[key];
  return rest;
}

async function writeProfile(supabase: SupabaseClient, userId: string, profile: BooklodProfile) {
  const { error } = await supabase
    .from("profiles")
    .upsert({ id: userId, data: storable(profile) }, { onConflict: "id" });
  if (error) throw fromDatabaseError(error, "Unable to save your profile.");
}

/** The profile plus the photoUrl exactly as stored in the row ("" when unset), for compare-and-set writes. */
async function loadStoredProfile(
  supabase: SupabaseClient,
  user: User,
): Promise<{ profile: BooklodProfile; storedPhoto: string }> {
  const { data, error } = await supabase.from("profiles").select("data").eq("id", user.id).maybeSingle();
  if (error) throw fromDatabaseError(error, "Unable to load your profile.");

  const fallback = defaultProfile(user);
  if (!data?.data) {
    await writeProfile(supabase, user.id, fallback);
    return { profile: fallback, storedPhoto: fallback.photoUrl || "" };
  }
  // Old rows may still hold a "plan" etc.; those are dropped here and filled in by withPlan.
  const stored = storable(data.data as Partial<BooklodProfile>) as Partial<BooklodProfile>;
  // Rows from before the name screen have no flag: false. Users can write their own
  // row directly (RLS), so only a real boolean true counts.
  return {
    profile: { ...fallback, ...stored, namePromptDone: stored.namePromptDone === true },
    storedPhoto: typeof stored.photoUrl === "string" ? stored.photoUrl : "",
  };
}

async function readStoredProfile(supabase: SupabaseClient, user: User): Promise<BooklodProfile> {
  return (await loadStoredProfile(supabase, user)).profile;
}

/** Loads the profile (creating the default on first use) with the real plan applied. */
export async function getOrCreateProfile(supabase: SupabaseClient, user: User): Promise<BooklodProfile> {
  const [profile, plan] = await Promise.all([readStoredProfile(supabase, user), getMyPlan(supabase)]);
  return withPlan(profile, plan);
}

/**
 * Writes only the changed keys (merge_profile_data, service role), so a
 * name-only save can't bring back a photo another request just replaced.
 * A new photo arrives as a data URL and is uploaded to Storage here; only its
 * canonical public URL is saved. Any other Storage URL must be the user's
 * current photo. A photo change is a compare-and-set on the stored photoUrl,
 * and after it commits the previous photo is deleted if it was the user's
 * own upload. Name-only patches never touch Storage.
 */
export async function updateProfile(
  supabase: SupabaseClient,
  user: User,
  patch: ProfilePatch,
): Promise<BooklodProfile> {
  const { profile: current, storedPhoto } = await loadStoredProfile(supabase, user);
  if (Object.keys(patch).length === 0) return withPlan(current, await getMyPlan(supabase));
  const db = createServiceClient();

  let fresh: { url: string; path: string } | null = null;
  let photo: string | undefined;
  if (patch.photoUrl !== undefined) {
    photo = patch.photoUrl;
    if (isWebpDataUrl(photo) && photo === storedPhoto) {
      // An old WebP photo sent back unchanged: leave it as it is. A new WebP is refused by the upload.
      photo = undefined;
    } else if (isDataUrl(photo)) {
      fresh = await uploadDataUrl(db, PHOTO_BUCKET, user.id, photo);
      photo = fresh.url;
    } else if (photo && onStorageHost(photo)) {
      const path = ownStoragePath(photo, PHOTO_BUCKET, user.id);
      if (!path) throw new ApiError("bad_request", "\"photoUrl\" must be your own uploaded photo.");
      if (path !== ownStoragePath(storedPhoto, PHOTO_BUCKET, user.id)) {
        throw new ApiError("conflict", "Your photo was changed on another device. Reload and try again.");
      }
      photo = publicUrl(PHOTO_BUCKET, path);
    }
  }

  const changes: Partial<BooklodProfile> = {};
  if (patch.name !== undefined) {
    changes.name = patch.name;
    changes.avatarInitial = initialOf(patch.name, current.email);
  }
  // Choosing a name or skipping both answer the one-time name screen. Never reset to false.
  if (patch.name !== undefined || patch.namePromptDone) changes.namePromptDone = true;
  if (photo !== undefined) changes.photoUrl = photo;
  if (patch.notifications !== undefined) {
    changes.notifications = { ...current.notifications, ...patch.notifications };
  }

  let saved = false;
  try {
    const { data, error } = await db.rpc("merge_profile_data", {
      p_user_id: user.id,
      p_changes: storable(changes),
      p_check_photo: photo !== undefined,
      p_expected_photo: storedPhoto,
    });
    if (error) throw fromDatabaseError(error, "Unable to save your profile.");
    saved = data === true;
  } catch (error) {
    if (fresh) await discardPhoto(db, user.id, fresh);
    throw error;
  }
  if (!saved) {
    if (fresh) await removePaths(db, PHOTO_BUCKET, [fresh.path]);
    throw new ApiError("conflict", "Your profile was changed on another device. Reload and try again.");
  }

  const next: BooklodProfile = { ...current, ...changes };
  const oldPath = ownStoragePath(storedPhoto, PHOTO_BUCKET, user.id);
  if (oldPath && photo !== undefined && oldPath !== ownStoragePath(photo, PHOTO_BUCKET, user.id)) {
    await removePaths(db, PHOTO_BUCKET, [oldPath]);
  }
  return withPlan(next, await getMyPlan(supabase));
}

/** The write failed, but may still have committed (timeout): only remove the upload if it isn't saved. */
async function discardPhoto(storage: SupabaseClient, userId: string, fresh: { url: string; path: string }) {
  try {
    const { data, error } = await storage.from("profiles").select("photo:data->>photoUrl").eq("id", userId).maybeSingle();
    if (error) throw error;
    if ((data as { photo: string | null } | null)?.photo !== fresh.url) {
      await removePaths(storage, PHOTO_BUCKET, [fresh.path]);
    }
  } catch (error) {
    console.error("[api] photo cleanup skipped", (error as Error)?.message);
  }
}

/**
 * Deletes the Supabase auth user (required by the app stores), then the
 * user's uploaded images; the foreign keys cascade profiles, libraries,
 * shelves, subscriptions and purchases.
 * Needs the service role: users can't delete library rows directly (that
 * would bypass Read-Only Mode), so there is no client-scoped fallback.
 */
export async function deleteAccount(userId: string): Promise<{ authUserDeleted: true }> {
  if (!isServiceRoleConfigured()) {
    throw new ApiError("server_misconfigured", "Account deletion needs SUPABASE_SERVICE_ROLE_KEY set on the server.");
  }
  const admin = createServiceClient();
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("[api] auth user delete failed", error);
    throw new ApiError("internal_error", "Unable to delete your account. Please try again.");
  }
  // Only once the account is gone (a failed delete keeps the images). The auth
  // cascade doesn't reach Storage. Best effort: leftovers are removed by the
  // storage-cleanup sweeper, since no row refers to them any more.
  await purgeUser(admin, userId);
  // Only after the account is really gone: deleting the RevenueCat customer
  // first and then failing above would make the next sync drop a paid
  // subscription. Best effort; this does NOT cancel the store subscription
  // (the user does that in the App Store / Google Play).
  await deleteRevenueCatSubscriber(userId);
  return { authUserDeleted: true };
}

// ---------------------------------------------------------------------------
// Share Your Shelf. The plan check and snapshot are built in the database
// (publish_my_shelf), so neither this API nor a client can skip them.
// ---------------------------------------------------------------------------
export async function publishShelf(supabase: SupabaseClient, user: User): Promise<BooklodProfile> {
  const { error } = await supabase.rpc("publish_my_shelf");
  if (error) {
    if (error.code === "42501") throw new ApiError("forbidden", "Sharing isn't included in your current plan.");
    throw fromDatabaseError(error, "Unable to publish your shelf.");
  }
  return getOrCreateProfile(supabase, user);
}

export async function stopSharing(supabase: SupabaseClient, user: User): Promise<BooklodProfile> {
  const { error } = await supabase.rpc("unpublish_my_shelf");
  if (error) throw fromDatabaseError(error, "Unable to turn off shelf sharing.");
  return getOrCreateProfile(supabase, user);
}

export async function loadSharedShelf(supabase: SupabaseClient, code: string): Promise<unknown> {
  const { data, error } = await supabase.rpc("get_shared_shelf", { share_code: code });
  if (error) throw fromDatabaseError(error, "Unable to load that shared shelf.");
  return data || null;
}
