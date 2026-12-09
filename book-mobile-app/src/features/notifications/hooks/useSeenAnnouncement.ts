import { useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppSettings } from "@/features/profile/hooks/useProfile";
import { currentAnnouncement, hasUnseenAnnouncement, SEEN_ANNOUNCEMENT_KEY } from "../announcement";

// The last announcement text the user opened. Not sensitive, so AsyncStorage is fine.
const seenKey = ["seenAnnouncement"] as const;

function useSeenText() {
  return useQuery({
    queryKey: seenKey,
    queryFn: async () => (await AsyncStorage.getItem(SEEN_ANNOUNCEMENT_KEY).catch(() => null)) ?? "",
    staleTime: Infinity,
  });
}

/** True while the bell should show its dot. Hidden until the stored text has loaded. */
export function useHasUnseenAnnouncement(): boolean {
  const { data: settings } = useAppSettings();
  const { data: seen, isSuccess } = useSeenText();
  return isSuccess && hasUnseenAnnouncement(settings, seen);
}

/** Remembers the current announcement as seen (call when Notifications is open). */
export function useMarkAnnouncementSeen() {
  const queryClient = useQueryClient();
  return useCallback(
    (settings: Parameters<typeof currentAnnouncement>[0]) => {
      const text = currentAnnouncement(settings);
      if (!text || queryClient.getQueryData(seenKey) === text) return;
      queryClient.setQueryData(seenKey, text);
      AsyncStorage.setItem(SEEN_ANNOUNCEMENT_KEY, text).catch(() => undefined);
    },
    [queryClient],
  );
}
