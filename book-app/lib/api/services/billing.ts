import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError, fromDatabaseError } from "../http";
import { UUID_PATTERN, type RevenueCatWebhookEvent } from "../validation";
import {
  baseProductId,
  fetchSubscriber,
  mapSubscriber,
  type BillingProducts,
  type BillingSnapshot,
  type MappedPurchase,
} from "./revenuecat";

// Every function here takes the service-role client (RLS does not apply) and
// is scoped by a user id that comes from a verified token or from an
// authenticated RevenueCat webhook. Purchase data never comes from a client.

/** Store product ids from public.plans, so prices/slots live in one place. */
export async function loadBillingProducts(admin: SupabaseClient): Promise<BillingProducts> {
  const { data, error } = await admin
    .from("plans")
    .select("id, kind, slots, store_product_id")
    .not("store_product_id", "is", null);
  if (error) throw fromDatabaseError(error, "Unable to load the plan catalogue.");
  const rows = (data || []) as { id: string; kind: string; slots: number | null; store_product_id: string }[];
  const premium = rows.find((r) => r.id === "premium" && r.kind === "plan");
  if (!premium) {
    // Without it every sync would read as "no subscription" and expire paid users.
    console.error("[billing] plans.premium has no store_product_id");
    throw new ApiError("server_misconfigured", "In-app purchases are not configured on the server.");
  }
  return {
    premiumProductId: baseProductId(premium.store_product_id),
    slotProductIds: rows
      .filter((r) => r.kind === "addon" && typeof r.slots === "number" && r.slots > 0)
      .map((r) => baseProductId(r.store_product_id)),
  };
}

/**
 * Users allowed to record sandbox slot packs (BILLING_SANDBOX_USER_IDS,
 * comma-separated UUIDs; empty = nobody). Read on every call so a change
 * takes effect without a code change.
 */
export function sandboxPackUserIds(): Set<string> {
  const raw = process.env.BILLING_SANDBOX_USER_IDS || "";
  return new Set(
    raw
      .split(",")
      .map((id) => id.trim().toLowerCase())
      .filter((id) => UUID_PATTERN.test(id)),
  );
}

/**
 * Sandbox packs from anyone else are simply never recorded. That is the
 * simplest safe rule: plan_for_user counts every recorded, unrefunded pack,
 * so nothing downstream has to know about the allowlist.
 */
export function recordablePurchases(userId: string, purchases: MappedPurchase[]): MappedPurchase[] {
  const allowSandbox = sandboxPackUserIds().has(userId.toLowerCase());
  return purchases.filter((purchase) => !purchase.isSandbox || allowSandbox);
}

/** Writes a mapped RevenueCat snapshot through the billing_* RPCs (all idempotent). */
export async function applyBillingSnapshot(admin: SupabaseClient, userId: string, snapshot: BillingSnapshot) {
  const sub = snapshot.subscription;
  const { error } = await admin.rpc("billing_apply_subscription", {
    p_user_id: userId,
    p_expires_at: sub?.expiresAt ?? null,
    p_will_renew: sub?.willRenew ?? false,
    p_store: sub?.store ?? null,
    p_status: sub?.status ?? "canceled",
    p_is_sandbox: sub?.isSandbox ?? false,
  });
  if (error) throw fromDatabaseError(error, "Unable to save your subscription.");

  for (const purchase of recordablePurchases(userId, snapshot.purchases)) {
    const { error: purchaseError } = await admin.rpc("billing_record_purchase", {
      p_user_id: userId,
      p_transaction_id: purchase.transactionId,
      p_store_product_id: purchase.productId,
      p_store: purchase.store,
      p_purchased_at: purchase.purchasedAt,
      p_refunded_at: purchase.refundedAt,
      p_is_sandbox: purchase.isSandbox,
    });
    if (purchaseError) throw fromDatabaseError(purchaseError, "Unable to save your purchases.");
  }
}

/** Asks RevenueCat for the user's purchases and stores them. */
export async function syncBilling(admin: SupabaseClient, userId: string): Promise<BillingSnapshot> {
  const products = await loadBillingProducts(admin);
  const snapshot = mapSubscriber(await fetchSubscriber(userId), products);
  await applyBillingSnapshot(admin, userId, snapshot);
  return snapshot;
}

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------
function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Constant-time check of the Authorization header against
 * REVENUECAT_WEBHOOK_AUTH. Both sides are hashed first so the buffers always
 * have equal length and the secret's length doesn't leak.
 */
export function isValidWebhookAuth(header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  return timingSafeEqual(sha256(header), sha256(secret));
}

export function webhookSecret(): string {
  const secret = process.env.REVENUECAT_WEBHOOK_AUTH;
  if (!secret) {
    throw new ApiError("server_misconfigured", "In-app purchases are not configured on the server.");
  }
  return secret;
}

async function userExists(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  return !error && Boolean(data?.user);
}

export interface WebhookResult {
  synced: string[];
  refunded: boolean;
  ignored: boolean;
}

/**
 * Handles one RevenueCat event. The payload is only a trigger: entitlements
 * are re-read from the REST API. Unknown users are ignored (200) so RevenueCat
 * doesn't retry forever; a RevenueCat outage throws (502) so it does retry.
 */
export async function handleWebhookEvent(admin: SupabaseClient, event: RevenueCatWebhookEvent): Promise<WebhookResult> {
  const result: WebhookResult = { synced: [], refunded: false, ignored: false };
  const candidates = event.type === "TRANSFER" ? event.transferUserIds : event.appUserId ? [event.appUserId] : [];

  for (const userId of candidates) {
    if (!(await userExists(admin, userId))) continue;
    await syncBilling(admin, userId);
    result.synced.push(userId);
  }

  // Refund of a slot pack: consumables don't expire, so the purchase row is
  // marked refunded explicitly. This runs AFTER the sync, so a refund event
  // that arrives before the purchase was ever recorded still sticks (the sync
  // records it, then it is marked). Only for known slot products of a known user.
  if (
    event.type === "CANCELLATION" &&
    event.transactionId &&
    event.productId &&
    event.appUserId &&
    result.synced.includes(event.appUserId)
  ) {
    const products = await loadBillingProducts(admin);
    if (products.slotProductIds.includes(baseProductId(event.productId))) {
      const { data, error } = await admin.rpc("billing_mark_refunded", { p_transaction_id: event.transactionId });
      if (error) throw fromDatabaseError(error, "Unable to record the refund.");
      result.refunded = data === true;
    }
  }
  result.ignored = result.synced.length === 0 && !result.refunded;
  return result;
}
