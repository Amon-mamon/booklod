import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { MessagesSquare, PenLine } from "lucide-react-native";
import { errorMessage } from "@/api/client";
import { AppHeader, Screen } from "@/components/layout/Screen";
import { AppText } from "@/components/ui/AppText";
import { Banner, EmptyState, LoadingView } from "@/components/ui/primitives";
import { useProfile } from "@/features/profile/hooks/useProfile";
import { C, radius } from "@/theme";
import type { AfterwordPost } from "@/types/booklod";
import { Avatar } from "../components/Avatar";
import { PostActions } from "../components/PostActions";
import { PostCard } from "../components/PostCard";
import { useAfterwordFeed } from "../hooks/useAfterword";

export function AfterwordScreen() {
  const { data, isLoading, error, refetch, isRefetching, fetchNextPage, hasNextPage, isFetchingNextPage } = useAfterwordFeed();
  const { data: me } = useProfile();
  const [menuPost, setMenuPost] = useState<AfterwordPost | null>(null);
  const posts = useMemo(() => data?.pages.flatMap((p) => p.posts) ?? [], [data]);

  const renderItem = useCallback(
    ({ item }: { item: AfterwordPost }) => (
      <PostCard post={item} clamp onPress={() => router.push(`/afterword/${item.id}`)} onMore={() => setMenuPost(item)} />
    ),
    [],
  );

  return (
    <Screen>
      <AppHeader />
      {isLoading ? (
        <LoadingView />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(p) => p.id}
          renderItem={renderItem}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={isRefetching && !isFetchingNextPage} onRefresh={() => void refetch()} tintColor={C.green} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => hasNextPage && !isFetchingNextPage && void fetchNextPage()}
          ListHeaderComponent={
            <View>
              <AppText weight="semibold" size={22}>
                Afterword
              </AppText>
              <AppText color={C.muted} style={{ marginTop: 2, marginBottom: 16 }}>
                Thoughts and conversations about books.
              </AppText>
              <Pressable
                onPress={() => router.push("/afterword/new")}
                style={({ pressed }) => [styles.prompt, pressed && { opacity: 0.9 }]}
                accessibilityRole="button"
                accessibilityLabel="Share your thoughts about a book"
              >
                <Avatar name={me?.name || "B"} photoUrl={me?.photoUrl || ""} size={32} />
                <AppText color={C.faint} style={{ flex: 1 }}>
                  Share your thoughts about a book…
                </AppText>
                <PenLine size={16} color={C.orange} />
              </Pressable>
              {error ? <Banner message={errorMessage(error, "Unable to load Afterword.")} onRetry={() => void refetch()} /> : null}
            </View>
          }
          ListEmptyComponent={
            error ? undefined : (
              <EmptyState icon={MessagesSquare} title="No posts yet" subtitle="Be the first to share what you're reading and what it made you think." />
            )
          }
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color={C.green} style={{ marginVertical: 16 }} /> : undefined}
        />
      )}
      <PostActions post={menuPost} onClose={() => setMenuPost(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  prompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.tan,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
});
