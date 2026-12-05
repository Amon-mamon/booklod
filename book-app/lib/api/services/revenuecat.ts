import { ApiError } from "../http";
import { STORE_TRANSACTION_ID_PATTERN } from "../validation";

// RevenueCat REST API v1. Server only: REVENUECAT_SECRET_API_KEY must never be
// exposed to a client (no NEXT_PUBLIC_ prefix). The RevenueCat app user id is
// the Supabase user id (the mobile app calls Purchases.logIn(user.id)).

const API_BASE = "https://api.revenuecat.com/v1";
const TIMEOUT_MS = 10_000;
/** RevenueCat entitlement attached to the Premium subscription. */
export const PREMIUM_ENTITLEMENT = "premium";
/** Upper bound on purchases read per product, so a huge payload can't fan out into thousands of RPCs. */
const MAX_PURCHASES_PER_PRODUCT = 200;

export type Store = "app_store" | "play_store";

export interface MappedSubscription {
  expiresAt: string;
  willRenew: boolean;
  store: Store | null;
  status: "active" | "canceled" | "past_due";
  /** RevenueCat is_sandbox (TestFlight / App Review / test cards). */
  isSandbox: boolean;
}

export interface MappedPurchase {
  transactionId: string;
  /** Store product id, e.g. bookload_slots_15. The slot count comes from plans.slots in the database. */
  productId: string;
  store: Store | null;
  purchasedAt: string | null;
  refundedAt: string | null;
  isSandbox: boolean;
}

export interface BillingSnapshot {
  /** null = RevenueCat shows no Premium subscription for this user. */
  subscription: MappedSubscription | null;
  purchases: MappedPurchase[];
}

export interface BillingProducts {
  /** Store product id of the Premium subscription (plans.store_product_id of "premium"). */
  premiumProductId: string;
  /** Store product ids of slot packs (add-ons with plans.slots). */
  slotProductIds: string[];
}

function secretKey(): string {
  const key = process.env.REVENUECAT_SECRET_API_KEY;
  if (!key) {
    throw new ApiError("server_misconfigured", "In-app purchases are not configured on the server.");
  }
  return key;
}

export function isRevenueCatConfigured(): boolean {
  return Boolean(process.env.REVENUECAT_SECRET_API_KEY);
}

function subscriberUrl(userId: string): string {
  return `${API_BASE}/subscribers/${encodeURIComponent(userId)}`;
}

/**
 * GET /v1/subscribers/{id}. Throws upstream_error when RevenueCat is down,
 * slow, or answers with something that isn't a subscriber object. Note that
 * RevenueCat creates the customer if it doesn't exist yet, so only call this
 * for real Supabase users.
 */
export async function fetchSubscriber(userId: string): Promise<unknown> {
  const key = secretKey();
  let response: Response;
  try {
    response = await fetch(subscriberUrl(userId), {
      method: "GET",
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    console.error("[billing] RevenueCat request failed", error instanceof Error ? error.name : "unknown");
    throw new ApiError("upstream_error", "The purchase service is unavailable. Try again in a moment.");
  }
  if (!response.ok) {
    console.error("[billing] RevenueCat returned", response.status);
    throw new ApiError("upstream_error", "The purchase service is unavailable. Try again in a moment.");
  }
  try {
    return await response.json();
  } catch {
    throw new ApiError("upstream_error", "The purchase service returned an invalid response.");
  }
}

/** DELETE /v1/subscribers/{id}, best effort (account deletion). Never throws. */
export async function deleteRevenueCatSubscriber(userId: string): Promise<boolean> {
  const key = process.env.REVENUECAT_SECRET_API_KEY;
  if (!key) return false;
  try {
    const response = await fetch(subscriberUrl(userId), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok && response.status !== 404) {
      console.error("[billing] RevenueCat subscriber delete returned", response.status);
      return false;
    }
    return true;
  } catch (error) {
    console.error("[billing] RevenueCat subscriber delete failed", error instanceof Error ? error.name : "unknown");
    return false;
  }
}

// ---------------------------------------------------------------------------
// Mapping. Pure functions, so they can be tested without the network.
// ---------------------------------------------------------------------------
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function date(value: unknown): Date | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time);
}

function toStore(value: unknown): Store | null {
  if (value === "app_store" || value === "mac_app_store") return "app_store";
  if (value === "play_store") return "play_store";
  return null;
}

/**
 * Google Play subscriptions are keyed "productId:basePlanId" in RevenueCat
 * (e.g. bookload_premium_yearly:yearly); iOS uses the plain product id. Both
 * are compared on the part before the first ":".
 */
export function baseProductId(key: string): string {
  const index = key.indexOf(":");
  return index === -1 ? key : key.slice(0, index);
}

// Sandbox purchases (is_sandbox: true) are mapped, not dropped, and the flag
// is carried through. Sandbox SUBSCRIPTIONS must grant Premium: Apple's App
// Review tests purchases in the sandbox against the production server, and
// sandbox subscriptions expire within hours on their own. Sandbox SLOT PACKS
// are free yet permanent, so billing.ts only records them for allowlisted
// testers (BILLING_SANDBOX_USER_IDS).

function mapSubscription(
  subscriber: Record<string, unknown>,
  premiumProductId: string,
  now: Date,
): MappedSubscription | null {
  const subscriptions = isRecord(subscriber.subscriptions) ? subscriber.subscriptions : {};
  const entitlements = isRecord(subscriber.entitlements) ? subscriber.entitlements : {};
  const entitlement = isRecord(entitlements[PREMIUM_ENTITLEMENT]) ? entitlements[PREMIUM_ENTITLEMENT] : null;

  // The store subscription entry is used for renewal/store/billing details.
  // Prefer the one the entitlement points at, else the latest-ending one.
  const wanted = typeof entitlement?.product_identifier === "string" ? entitlement.product_identifier : null;
  let entry: Record<string, unknown> | null = null;
  let entryExpires: Date | null = null;
  let entryPreferred = false;
  for (const [key, value] of Object.entries(subscriptions)) {
    if (baseProductId(key) !== premiumProductId || !isRecord(value)) continue;
    const expires = date(value.expires_date);
    const preferred = wanted !== null && key === wanted;
    if (entryPreferred && !preferred) continue;
    const later = expires !== null && (entryExpires === null || expires > entryExpires);
    if (entry === null || (preferred && !entryPreferred) || later) {
      entry = value;
      entryExpires = expires;
      entryPreferred = preferred;
    }
  }

  // Premium status comes primarily from the store-agnostic entitlement. Lifetime
  // grants (entitlement without expires_date) are not something we sell and
  // fall back to the subscription entry.
  let expires = entitlement ? date(entitlement.expires_date) : null;
  if (!expires) expires = entryExpires;
  if (!expires) return null;
  const refunded = entry ? date(entry.refunded_at) : null;
  if (refunded && refunded < expires) expires = refunded;

  const active = expires > now;
  const unsubscribed = entry ? date(entry.unsubscribe_detected_at) !== null : true;
  const willRenew = active && entry !== null && refunded === null && !unsubscribed;
  const billingIssue = entry ? date(entry.billing_issues_detected_at) !== null : false;
  return {
    expiresAt: expires.toISOString(),
    willRenew,
    store: entry ? toStore(entry.store) : toStore(entitlement?.store),
    status: !willRenew ? "canceled" : billingIssue ? "past_due" : "active",
    isSandbox: entry ? entry.is_sandbox === true : entitlement?.is_sandbox === true,
  };
}

function mapPurchases(subscriber: Record<string, unknown>, slotProductIds: string[]): MappedPurchase[] {
  const nonSubscriptions = isRecord(subscriber.non_subscriptions) ? subscriber.non_subscriptions : {};
  const purchases: MappedPurchase[] = [];
  const seen = new Set<string>();
  for (const [key, list] of Object.entries(nonSubscriptions)) {
    const productId = baseProductId(key);
    if (!slotProductIds.includes(productId) || !Array.isArray(list)) continue;
    for (const entry of list.slice(0, MAX_PURCHASES_PER_PRODUCT)) {
      if (!isRecord(entry)) continue;
      // The store's transaction id matches webhook transaction_id (used for refunds).
      const candidate = typeof entry.store_transaction_id === "string" && entry.store_transaction_id
        ? entry.store_transaction_id
        : entry.id;
      if (typeof candidate !== "string" || !STORE_TRANSACTION_ID_PATTERN.test(candidate)) continue;
      if (seen.has(candidate)) continue;
      seen.add(candidate);
      purchases.push({
        transactionId: candidate,
        productId,
        store: toStore(entry.store),
        purchasedAt: date(entry.purchase_date)?.toISOString() ?? null,
        refundedAt: date(entry.refunded_at)?.toISOString() ?? null,
        isSandbox: entry.is_sandbox === true,
      });
    }
  }
  return purchases;
}

/**
 * Turns a GET /v1/subscribers response into what the database needs. Throws
 * upstream_error when the body doesn't contain a subscriber object, so a
 * broken response can never be read as "this user has nothing".
 */
export function mapSubscriber(raw: unknown, products: BillingProducts, now = new Date()): BillingSnapshot {
  if (!isRecord(raw) || !isRecord(raw.subscriber)) {
    throw new ApiError("upstream_error", "The purchase service returned an invalid response.");
  }
  const subscriber = raw.subscriber;
  for (const key of ["subscriptions", "non_subscriptions", "entitlements"]) {
    if (subscriber[key] !== undefined && !isRecord(subscriber[key])) {
      throw new ApiError("upstream_error", "The purchase service returned an invalid response.");
    }
  }
  return {
    subscription: mapSubscription(subscriber, products.premiumProductId, now),
    purchases: mapPurchases(subscriber, products.slotProductIds),
  };
}
