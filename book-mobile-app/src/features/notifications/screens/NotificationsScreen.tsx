import { useEffect } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Bell, Megaphone } from "lucide-react-native";
import { BackHeader, Screen } from "@/components/layout/Screen";
import { AppText } from "@/components/ui/AppText";
import { Card, EmptyState, LoadingView } from "@/components/ui/primitives";
import { useAppSettings } from "@/features/profile/hooks/useProfile";
import { useMarkAnnouncementSeen } from "../hooks/useSeenAnnouncement";
import { currentAnnouncement } from "../announcement";
import { C, radius } from "@/theme";

// shortcut: only shows the admin announcement; add a notifications API when reminders/updates are sent per user.
export function NotificationsScreen() {
  const { data: settings, isLoading, refetch, isRefetching } = useAppSettings();
  const announcement = currentAnnouncement(settings);
  const markSeen = useMarkAnnouncementSeen();

  // Opening Notifications clears the bell dot until the announcement text changes.
  useEffect(() => {
    if (settings) markSeen(settings);
  }, [settings, markSeen]);

  return (
    <Screen>
      <BackHeader title="Notifications" />
      {isLoading ? (
        <LoadingView />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.green} />}
        >
          {announcement ? (
            <Card style={styles.item}>
              <View style={styles.icon}>
                <Megaphone size={18} color={C.orange} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText weight="medium">From Booklod</AppText>
                <AppText color={C.muted} style={{ marginTop: 2 }}>
                  {announcement}
                </AppText>
              </View>
            </Card>
          ) : (
            <EmptyState icon={Bell} title="You're all caught up" subtitle="Updates about Booklod will show up here." />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  icon: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: C.orangeT, alignItems: "center", justifyContent: "center" },
});
