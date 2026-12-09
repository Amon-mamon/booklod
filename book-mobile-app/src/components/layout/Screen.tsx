import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ArrowLeft, Bell } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { Wordmark } from "@/components/ui/LogoMark";
import { useHasUnseenAnnouncement } from "@/features/notifications/hooks/useSeenAnnouncement";
import { C } from "@/theme";

/** Cream page background with safe-area padding at the top. */
export function Screen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View style={[styles.screen, { paddingTop: insets.top + 12 }]}>{children}</View>;
}

/** App header used on the tab screens: logo on the left, notifications bell on the right. */
export function AppHeader() {
  // The dot clears once the current announcement has been opened in Notifications.
  const hasNews = useHasUnseenAnnouncement();
  return (
    <View style={styles.header}>
      <Wordmark />
      <Pressable
        onPress={() => router.push("/notifications")}
        accessibilityRole="button"
        accessibilityLabel={hasNews ? "Notifications, new update" : "Notifications"}
        hitSlop={8}
        style={styles.bell}
      >
        <Bell size={22} color={C.navy} />
        {hasNews ? <View style={styles.dot} /> : null}
      </Pressable>
    </View>
  );
}

/** Back arrow + optional title, used on stacked screens. */
export function BackHeader({ title, right }: { title?: string; right?: ReactNode }) {
  return (
    <View style={styles.backHeader}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/library"))}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={8}
        style={styles.backButton}
      >
        <ArrowLeft size={20} color={C.navy} />
      </Pressable>
      {title ? (
        <AppText weight="semibold" size={20} style={{ flex: 1 }}>
          {title}
        </AppText>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.cream, paddingHorizontal: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 20 },
  backHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 },
  backButton: { padding: 8, marginLeft: -8, borderRadius: 999 },
  bell: { padding: 6, marginRight: -6 },
  dot: { position: "absolute", top: 5, right: 5, width: 8, height: 8, borderRadius: 4, backgroundColor: C.orange, borderWidth: 1.5, borderColor: C.cream },
});
