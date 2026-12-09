import { getSupabaseClient } from "../../../lib/supabase/client";
import { apiFetch, publicApiFetch } from "../../shared/api-client";
import type { BooklodProfile } from "../../shared/types";

export interface PublicPlan {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  billingInterval: "one_time" | "month" | "year";
  bookLimit: number | null;
  canShare: boolean;
  selfService: boolean;
  sortOrder: number;
  features: string[];
  kind: "plan" | "addon";
  /** Permanent slots an add-on adds (slots_15 / slots_50). */
  slots: number | null;
  /** App Store / Google Play product id. */
  storeProductId: string | null;
}

export interface AppSettings {
  announcement_enabled: boolean;
  announcement_text: string;
  support_email: string;
  pricing_footnote: string;
}

/** Fields the user may change. Plan fields are server-owned and never sent. */
export interface ProfilePatch {
  name?: string;
  photoUrl?: string;
  notifications?: Partial<BooklodProfile["notifications"]>;
  /** Only ever sent as true ("Skip for now" on the name step). */
  namePromptDone?: true;
}

export interface MeResponse {
  profile: BooklodProfile;
  isAdmin: boolean;
}

/**
 * The profile comes from the API so it carries the server-computed plan
 * fields (bookLimit, readOnly, accessEndsAt, ...). The server creates the
 * default profile on first call.
 */
export async function loadMe(): Promise<MeResponse> {
  const res = await apiFetch<{ profile: BooklodProfile; isAdmin?: boolean }>("/api/v1/me");
  return { profile: res.profile, isAdmin: res.isAdmin === true };
}

export async function updateMyProfile(patch: ProfilePatch): Promise<BooklodProfile> {
  const body: ProfilePatch = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.photoUrl !== undefined) body.photoUrl = patch.photoUrl;
  if (patch.notifications !== undefined) body.notifications = patch.notifications;
  if (patch.namePromptDone === true) body.namePromptDone = true;
  const res = await apiFetch<{ profile: BooklodProfile }>("/api/v1/me", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  return res.profile;
}

export async function loadPlans(): Promise<PublicPlan[]> {
  const res = await publicApiFetch<{ plans?: unknown }>("/api/v1/plans");
  const rows = Array.isArray(res?.plans) ? (res.plans as Record<string, unknown>[]) : [];
  return rows.map(toPublicPlan);
}

function toPublicPlan(row: Record<string, unknown>): PublicPlan {
  const interval = row.billingInterval;
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    priceCents: Number(row.priceCents ?? 0),
    currency: String(row.currency ?? "PHP"),
    billingInterval: interval === "month" || interval === "year" ? interval : "one_time",
    bookLimit: typeof row.bookLimit === "number" ? row.bookLimit : null,
    canShare: row.canShare === true,
    selfService: row.selfService === true,
    sortOrder: Number(row.sortOrder ?? 0),
    features: Array.isArray(row.features) ? row.features.filter((f): f is string => typeof f === "string") : [],
    kind: row.kind === "addon" ? "addon" : "plan",
    slots: typeof row.slots === "number" ? row.slots : null,
    storeProductId: typeof row.storeProductId === "string" ? row.storeProductId : null,
  };
}

export async function loadSettings(): Promise<AppSettings> {
  const settings: AppSettings = {
    announcement_enabled: false,
    announcement_text: "",
    support_email: "",
    pricing_footnote: "",
  };
  const { data, error } = await getSupabaseClient().from("app_settings").select("key, value");
  if (error) throw error;
  for (const { key, value } of data || []) {
    if (key in settings && typeof value === typeof settings[key as keyof AppSettings]) {
      (settings as unknown as Record<string, unknown>)[key] = value;
    }
  }
  return settings;
}

export function formatPrice(plan: Pick<PublicPlan, "priceCents" | "currency">): string {
  const amount = plan.priceCents / 100;
  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: plan.currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${plan.currency} ${amount}`;
  }
}

export function intervalLabel(interval: PublicPlan["billingInterval"]): string {
  return interval === "month" ? "/month" : interval === "year" ? "/year" : "one-time";
}

// ---------------------------------------------------------------------------
// Share Your Shelf. The database checks the plan (canShare) and builds the
// snapshot itself, so only titles/authors/status are ever published.
// ---------------------------------------------------------------------------
/** Turns sharing on, or refreshes the published snapshot. Returns the updated profile. */
export async function publishMyShelf(): Promise<BooklodProfile> {
  const res = await apiFetch<{ profile: BooklodProfile }>("/api/v1/share", { method: "POST" });
  return res.profile;
}

export async function unpublishMyShelf(): Promise<BooklodProfile> {
  const res = await apiFetch<{ profile: BooklodProfile }>("/api/v1/share", { method: "DELETE" });
  return res.profile;
}

export async function loadSharedShelf(code: string): Promise<unknown> {
  const { data, error } = await getSupabaseClient().rpc("get_shared_shelf", {
    share_code: code,
  });

  if (error) throw error;
  return data || null;
}

/**
 * Permanently removes the account. Goes through the API so the server can
 * also delete the Supabase auth user (needs SUPABASE_SERVICE_ROLE_KEY).
 * This does not cancel an App Store / Google Play subscription.
 */
export async function deleteAccount(): Promise<void> {
  await apiFetch("/api/v1/me", { method: "DELETE" });
}
