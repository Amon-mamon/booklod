import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiRequestError } from "@/api/client";
import { billingApi } from "@/api/endpoints";
import { queryKeys } from "@/features/library/hooks/useLibrary";
import { buy, loadStoreCatalog, purchasesAvailable, restore, type PurchaseItem } from "@/lib/purchases";
import { useAuth } from "@/providers/AuthProvider";
import type { BookloadProfile } from "@/types/bookload";

export const billingKeys = {
  catalog: ["billing", "catalog"] as const,
};

/** Store products with localized prices. Disabled when purchases aren't available. */
export function useStoreCatalog() {
  return useQuery({
    queryKey: billingKeys.catalog,
    queryFn: loadStoreCatalog,
    enabled: purchasesAvailable,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

/** Writes the server's profile into the cache and refetches anything the plan affects. */
function useApplyProfile() {
  const queryClient = useQueryClient();
  return (profile: BookloadProfile) => {
    queryClient.setQueryData(queryKeys.profile, profile);
    void queryClient.invalidateQueries({ queryKey: queryKeys.library });
    void queryClient.invalidateQueries({ queryKey: ["digest"] });
  };
}

/** POST /billing/sync: the server re-reads purchases from RevenueCat. */
export function useBillingSync() {
  const apply = useApplyProfile();
  return useMutation({
    mutationFn: async () => (await billingApi.sync()).profile,
    onSuccess: apply,
  });
}

export const SYNC_AFTER_PURCHASE_FAILED =
  "Your purchase went through, but we couldn't update your account yet. Tap Restore Purchases to try again.";

/**
 * Store purchase, then server sync. Resolves `null` when the user cancelled
 * (not an error). If the store charged but the sync failed, the error says so.
 */
export function usePurchase() {
  const apply = useApplyProfile();
  const userId = useAuth().session?.user.id ?? null;
  return useMutation({
    mutationFn: async (item: PurchaseItem): Promise<BookloadProfile | null> => {
      // Purchases are credited to this Supabase user; buy() refuses if RevenueCat disagrees.
      const completed = await buy(item, userId);
      if (!completed) return null;
      try {
        return (await billingApi.sync()).profile;
      } catch (error) {
        const status = error instanceof ApiRequestError ? error.status : 0;
        throw new ApiRequestError(status, "sync_failed", SYNC_AFTER_PURCHASE_FAILED);
      }
    },
    onSuccess: (profile) => {
      if (profile) apply(profile);
    },
  });
}

/** Restore with the store, then let the server re-read everything. */
export function useRestorePurchases() {
  const apply = useApplyProfile();
  const userId = useAuth().session?.user.id ?? null;
  return useMutation({
    mutationFn: async () => {
      await restore(userId);
      return (await billingApi.sync()).profile;
    },
    onSuccess: apply,
  });
}

// One sync per signed-in user per app launch (survives remounts).
const syncedThisLaunch = new Set<string>();

/** Best-effort sync on app start, so renewals/expiries show up without a purchase. */
export function useStartupBillingSync(userId: string | null) {
  const { mutate } = useBillingSync();
  useEffect(() => {
    if (!userId || syncedThisLaunch.has(userId)) return;
    syncedThisLaunch.add(userId);
    // Failures are ignored here: GET /me still returns the server's current plan.
    mutate(undefined, { onError: () => undefined });
  }, [userId, mutate]);
}
