import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useProfile } from "./useProfile";

// Set after the name step is done, or after a failed skip so a network error
// doesn't block the app. Lives in the query cache, so it resets with the user
// (AuthProvider clears the cache) and on the next app start.
const DISMISSED_KEY = ["namePromptDismissed"] as const;

/**
 * Whether the one-time "What name should other readers see?" step should show.
 * `loading` is true while a signed-in user's profile hasn't loaded yet. A
 * failed profile load lets the user into the app rather than blocking it.
 */
export function useNamePrompt(signedIn: boolean) {
  const profile = useProfile(signedIn);
  const { data: dismissed } = useQuery<boolean>({ queryKey: DISMISSED_KEY, queryFn: () => false, enabled: false });
  return {
    loading: signedIn && profile.isPending,
    needsName: signedIn && profile.data?.namePromptDone === false && dismissed !== true,
  };
}

/** Lets the user past the name step for this session. */
export function useDismissNamePrompt() {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.setQueryData(DISMISSED_KEY, true), [queryClient]);
}
