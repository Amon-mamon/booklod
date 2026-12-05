import { useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  FlatList,
  LayoutAnimation,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { router } from "expo-router";
import { Library as LibraryIcon, Search, SlidersHorizontal } from "lucide-react-native";
import { errorMessage } from "@/api/client";
import { AppHeader, Screen } from "@/components/layout/Screen";
import { Banner, Choice, EmptyState, LoadingView } from "@/components/ui/primitives";
import { TextField } from "@/components/ui/TextField";
import { C, radius } from "@/theme";
import { filterBooks, FORMAT_FILTERS, OWNERSHIP_FILTERS, READING_FILTERS } from "@/utils/book-meta";
import { BookCard } from "../components/BookCard";
import { useLibrary } from "../hooks/useLibrary";
import { useAppSettings, useProfile } from "@/features/profile/hooks/useProfile";
import { LimitNotice, ReadOnlyNotice } from "@/features/billing/components/UpgradePrompt";
import { isPremiumActive } from "@/features/billing/plan";
import { AppText } from "@/components/ui/AppText";

const OPEN_MS = 700;
const CLOSE_MS = 280;

export function LibraryScreen() {
  const { data, isLoading, error, refetch, isRefetching } = useLibrary();
  const { data: settings } = useAppSettings();
  const { data: profile } = useProfile();
  const [query, setQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<string>("All");
  const [readingFilter, setReadingFilter] = useState<string>("All");
  const [ownershipFilter, setOwnershipFilter] = useState<string>("All");
  const filtering = formatFilter !== "All" || readingFilter !== "All" || ownershipFilter !== "All";

  const { open: filtersOpen, mounted: panelMounted, progress, toggle: toggleFilters } = useFilterPanel();
  const spin = progress.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] });

  const rows = [
    { label: "Format", options: FORMAT_FILTERS, value: formatFilter, onChange: setFormatFilter, color: C.orange },
    { label: "Reading status", options: READING_FILTERS, value: readingFilter, onChange: setReadingFilter, color: C.navy },
    { label: "Ownership", options: OWNERSHIP_FILTERS, value: ownershipFilter, onChange: setOwnershipFilter, color: C.green },
  ];

  const books = useMemo(() => data?.books ?? [], [data]);
  const filtered = useMemo(
    () => filterBooks(books, query, readingFilter, ownershipFilter, formatFilter),
    [books, query, readingFilter, ownershipFilter, formatFilter],
  );

  return (
    <Screen>
      <AppHeader />
      {isLoading ? (
        <LoadingView />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(b) => b.id}
          renderItem={({ item }) => <BookCard book={item} onPress={() => router.push(`/books/${item.id}`)} />}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.green} />}
          ListHeaderComponent={
            <View>
              {settings?.announcement_enabled && settings.announcement_text ? (
                <Banner tone="success" message={settings.announcement_text} />
              ) : null}
              {error ? <Banner message={errorMessage(error, "Unable to load your library.")} onRetry={refetch} /> : null}
              {profile?.readOnly ? (
                <ReadOnlyNotice profile={profile} />
              ) : profile && data && books.length >= profile.bookLimit ? (
                <LimitNotice bookLimit={profile.bookLimit} premium={isPremiumActive(profile)} />
              ) : null}
              {profile && data ? (
                <AppText size={12} color={C.muted} style={{ marginBottom: 8 }} accessibilityLabel={`${books.length} of ${profile.bookLimit} books used`}>
                  {`${books.length} / ${profile.bookLimit} books · ${profile.planName}`}
                </AppText>
              ) : null}
              <View style={styles.searchRow}>
                <View style={styles.search}>
                  <Search size={16} color={C.subtle} style={styles.searchIcon} />
                  <TextField
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search your library..."
                    accessibilityLabel="Search your library"
                    returnKeyType="search"
                    style={{ paddingLeft: 36 }}
                  />
                </View>
                <Pressable
                  onPress={toggleFilters}
                  accessibilityRole="button"
                  accessibilityLabel={filtering ? "Filters (active)" : "Filters"}
                  accessibilityState={{ expanded: filtersOpen }}
                  style={[styles.filterButton, filtersOpen && { backgroundColor: C.navy, borderColor: C.navy }]}
                >
                  <Animated.View style={{ transform: [{ rotate: spin }] }}>
                    <SlidersHorizontal size={18} color={filtersOpen ? C.white : C.navy} />
                  </Animated.View>
                  {filtering ? <View style={styles.filterDot} /> : null}
                </Pressable>
              </View>
              {panelMounted ? (
                <View style={{ marginBottom: 4 }}>
                  {rows.map((row, r) => (
                    <ScrollView
                      key={row.label}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chips}
                      accessibilityLabel={row.label}
                    >
                      {row.options.map((option, i) => (
                        <PopIn key={option} progress={progress} start={Math.min(0.5, r * 0.13 + i * 0.06)}>
                          <Choice
                            label={option}
                            active={row.value === option}
                            onPress={() => row.onChange(option)}
                            activeColor={row.color}
                            rounded="pill"
                            small
                          />
                        </PopIn>
                      ))}
                    </ScrollView>
                  ))}
                </View>
              ) : null}
              <View style={{ height: 12 }} />
            </View>
          }
          ListEmptyComponent={
            error ? undefined : books.length === 0 ? (
              <EmptyState
                icon={LibraryIcon}
                title="Your shelf is empty"
                subtitle={profile?.readOnly ? "Your library is read-only." : "Tap + to log the first one."}
              />
            ) : (
              <EmptyState icon={Search} title="No books match" subtitle="Try a different search or filter." />
            )
          }
        />
      )}
    </Screen>
  );
}

/**
 * Open: the panel's height eases in (LayoutAnimation) while `progress` runs 0 -> 1 and the chips pop in.
 * Close: `progress` runs back to 0 (chips leave in reverse), then the panel collapses.
 * Respects the OS "reduce motion" setting.
 */
function useFilterPanel() {
  const [progress] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => sub.remove();
  }, []);

  const resize = () => {
    if (!reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.create(240, "easeInEaseOut", "opacity"));
  };

  const toggle = () => {
    const opening = !open;
    setOpen(opening);
    progress.stopAnimation();
    if (opening) {
      resize();
      setMounted(true);
      Animated.timing(progress, { toValue: 1, duration: reduceMotion ? 0 : OPEN_MS, easing: Easing.linear, useNativeDriver: true }).start();
    } else {
      Animated.timing(progress, { toValue: 0, duration: reduceMotion ? 0 : CLOSE_MS, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(
        ({ finished }) => {
          // Not finished means it was reopened mid-close: keep the panel.
          if (!finished) return;
          resize();
          setMounted(false);
        },
      );
    }
  };

  return { open, mounted, progress, toggle };
}

/** Each chip bounces in from the right during its own slice [start, start + 0.45] of the panel's progress. */
function PopIn({ progress, start, children }: { progress: Animated.Value; start: number; children: React.ReactNode }) {
  const style = useMemo(() => {
    const t = progress.interpolate({
      inputRange: [start, start + 0.45],
      outputRange: [0, 1],
      extrapolate: "clamp",
      easing: Easing.out(Easing.back(2)),
    });
    return {
      opacity: progress.interpolate({ inputRange: [start, start + 0.2], outputRange: [0, 1], extrapolate: "clamp" }),
      transform: [
        { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) },
        { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) },
        { scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
      ],
    };
  }, [progress, start]);
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  search: { flex: 1, justifyContent: "center" },
  filterButton: {
    width: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: C.tan,
    backgroundColor: C.white,
    alignItems: "center",
    justifyContent: "center",
  },
  filterDot: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.orange,
    borderWidth: 1.5,
    borderColor: C.white,
  },
  searchIcon: { position: "absolute", left: 12, zIndex: 1 },
  chips: { gap: 6, paddingVertical: 4 },
});
