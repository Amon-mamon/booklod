// In-app purchases through RevenueCat (react-native-purchases).
//
// The app only *starts* purchases. Entitlements are decided by the server:
// after any purchase or restore the client calls POST /billing/sync and uses
// the profile it returns. See docs/plans-and-billing.md.
//
// Purchases need a development/store build. On web, in Expo Go, or without a
// public SDK key everything here is a safe no-op and `purchasesAvailable` is false.
import { Linking, Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import Purchases, {
  PRODUCT_CATEGORY,
  PURCHASES_ERROR_CODE,
  type PurchasesPackage,
  type PurchasesStoreProduct,
} from "react-native-purchases";
import { env } from "@/config/env";

export const PREMIUM_PRODUCT_ID = "bookload_premium_yearly";
export const PREMIUM_OFFERING_ID = "default";
/** Consumable slot packs and the slots each one adds. */
export const SLOT_PACKS = [
  { productId: "bookload_slots_15", slots: 15 },
  { productId: "bookload_slots_50", slots: 50 },
] as const;

const apiKey = Platform.OS === "ios" ? env.revenueCatIosKey : Platform.OS === "android" ? env.revenueCatAndroidKey : "";
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export const purchasesAvailable = Boolean(apiKey) && !isExpoGo && (Platform.OS === "ios" || Platform.OS === "android");

export const PURCHASES_UNAVAILABLE_MESSAGE = "Purchases aren't available in this build.";

export const ACCOUNT_MISMATCH_MESSAGE = "Couldn't verify your account for purchases. Please try again.";
export const SIGNED_OUT_MESSAGE = "Sign in to make or restore purchases.";

let configured = false;
/** RevenueCat identity we know is active. `undefined` = unknown (a logIn/logOut failed). */
let confirmedUserId: string | null | undefined;
let identityQueue: Promise<void> = Promise.resolve();

function logWarning(context: string, error: unknown) {
  if (__DEV__) console.warn(`[purchases] ${context}`, error);
}

/** Runs identity changes one at a time so a purchase never races a logIn/logOut. */
function enqueue(task: () => Promise<void>): Promise<void> {
  identityQueue = identityQueue.then(task, task);
  return identityQueue;
}

/**
 * Point RevenueCat at the signed-in Supabase user (app user id = Supabase user id),
 * or back to an anonymous id on sign-out. The identity is only marked as switched
 * after the SDK call resolves; purchases re-check it anyway (see verifyIdentity).
 */
export function setPurchasesUser(userId: string | null): Promise<void> {
  if (!purchasesAvailable) return Promise.resolve();
  return enqueue(async () => {
    try {
      if (!configured) {
        Purchases.configure({ apiKey, appUserID: userId });
        configured = true;
        confirmedUserId = userId;
        return;
      }
      if (userId === confirmedUserId) return;
      confirmedUserId = undefined; // unknown until the call below succeeds
      if (userId) {
        await Purchases.logIn(userId);
      } else if (!(await Purchases.isAnonymous())) {
        await Purchases.logOut();
      }
      confirmedUserId = userId;
    } catch (error) {
      logWarning("identify failed", error);
    }
  });
}

/** Waits for any pending logIn/logOut. */
async function ready(): Promise<void> {
  if (!purchasesAvailable) throw new Error(PURCHASES_UNAVAILABLE_MESSAGE);
  await identityQueue;
  if (!configured) throw new Error(PURCHASES_UNAVAILABLE_MESSAGE);
}

/**
 * Before any purchase or restore: RevenueCat's current app user id must be the
 * signed-in Supabase user, or the server would credit another account. On a
 * mismatch, retry logIn once; if it still doesn't match, refuse (no store sheet).
 */
async function verifyIdentity(expectedUserId: string | null | undefined): Promise<void> {
  await ready();
  if (!expectedUserId) throw new Error(SIGNED_OUT_MESSAGE);
  const matches = async () => {
    try {
      return (await Purchases.getAppUserID()) === expectedUserId;
    } catch (error) {
      logWarning("getAppUserID failed", error);
      return false;
    }
  };
  if (await matches()) return;
  await enqueue(async () => {
    try {
      confirmedUserId = undefined;
      await Purchases.logIn(expectedUserId);
      confirmedUserId = expectedUserId;
    } catch (error) {
      logWarning("logIn retry failed", error);
    }
  });
  if (!(await matches())) throw new Error(ACCOUNT_MISMATCH_MESSAGE);
}

export interface StoreCatalog {
  /** Annual package of the `default` offering, if the store returned it. */
  premium: PurchasesPackage | null;
  /** Slot packs in SLOT_PACKS order, with the slots each adds. */
  slotPacks: { product: PurchasesStoreProduct; slots: number }[];
}

export async function loadStoreCatalog(): Promise<StoreCatalog> {
  await ready();
  const [offerings, products] = await Promise.all([
    Purchases.getOfferings(),
    Purchases.getProducts(
      SLOT_PACKS.map((p) => p.productId),
      PRODUCT_CATEGORY.NON_SUBSCRIPTION,
    ),
  ]);
  const offering = offerings.all[PREMIUM_OFFERING_ID] ?? offerings.current;
  const premium =
    offering?.annual ??
    // Google Play reports "productId:basePlanId", so compare the part before ":".
    offering?.availablePackages.find((p) => p.product.identifier.split(":")[0] === PREMIUM_PRODUCT_ID) ??
    null;
  const slotPacks = SLOT_PACKS.flatMap(({ productId, slots }) => {
    const product = products.find((p) => p.identifier === productId);
    return product ? [{ product, slots }] : [];
  });
  return { premium, slotPacks };
}

export type PurchaseItem = { kind: "premium"; pkg: PurchasesPackage } | { kind: "slots"; product: PurchasesStoreProduct };

/**
 * Returns false when the user cancelled the store sheet (not an error).
 * `userId` is the signed-in Supabase user the purchase must be credited to.
 */
export async function buy(item: PurchaseItem, userId: string | null | undefined): Promise<boolean> {
  await verifyIdentity(userId);
  try {
    if (item.kind === "premium") await Purchases.purchasePackage(item.pkg);
    else await Purchases.purchaseStoreProduct(item.product);
    return true;
  } catch (error) {
    if (isPurchaseCancelled(error)) return false;
    throw toError(error, "The purchase didn't go through. You haven't been charged.");
  }
}

export async function restore(userId: string | null | undefined): Promise<void> {
  await verifyIdentity(userId);
  try {
    await Purchases.restorePurchases();
  } catch (error) {
    throw toError(error, "Couldn't restore purchases. Please try again.");
  }
}

/** Opens the store's subscription management (RevenueCat first, store URL as fallback). */
export async function manageSubscriptions(): Promise<void> {
  if (purchasesAvailable && configured) {
    try {
      await Purchases.showManageSubscriptions();
      return;
    } catch (error) {
      logWarning("showManageSubscriptions failed", error);
    }
  }
  const url =
    Platform.OS === "android"
      ? `https://play.google.com/store/account/subscriptions?sku=${PREMIUM_PRODUCT_ID}&package=${Constants.expoConfig?.android?.package ?? "com.bookload.app"}`
      : "https://apps.apple.com/account/subscriptions";
  await Linking.openURL(url);
}

export function isPurchaseCancelled(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; userCancelled?: unknown };
  return e.userCancelled === true || e.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR;
}

function toError(error: unknown, fallback: string): Error {
  const message = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : "";
  return new Error(message || fallback);
}
