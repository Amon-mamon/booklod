import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, FlatList, LayoutAnimation, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Library as LibraryIcon, Search, SlidersHorizontal } from "lucide-react-native";
import { errorMessage } from "@/api/client";
import { AppHeader, Screen } from "@/components/layout/Screen";
import { Banner, EmptyState, LoadingView } from "@/components/ui/primitives";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { C, radius } from "@/theme";
import { filterBooks, FORMAT_FILTERS, OWNERSHIP_FILTERS, READING_FILTERS } from "@/utils/book-meta";
import { BookCard } from "../components/BookCard";
import { SelectField } from "../components/SelectField";
import { useLibrary } from "../hooks/useLibrary";
import { useAppSettings, useProfile } from "@/features/profile/hooks/useProfile";
import { LimitNotice, ReadOnlyNotice } from "@/features/billing/components/UpgradePrompt";
import { isPremiumActive } from "@/features/billing/plan";

export function LibraryScreen() {
  const { data, isLoading, error, refetch, isRefetching } = useLibrary();
  const { data: settings } = useAppSettings();
  const { data: profile } = useProfile();
  const [query, setQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<string>("All");
  const [readingFilter, setReadingFilter] = useState<string>("All");
  const [ownershipFilter, setOwnershipFilter] = useState<string>("All");
  const filtering = formatFilter !== "All" || readingFilter !== "All" || ownershipFilter !== "All";

  const activeCount = [formatFilter, readingFilter, ownershipFilter].filter((v) => v !== "All").length;
  const { open: filtersOpen, toggle: toggleFilters } = useFilterPanel();

  const clearFilters = () => {
    setFormatFilter("All");
    setReadingFilter("All");
    setOwnershipFilter("All");
  };
  // Ownership only exists on physical books, so picking E-book resets and locks it.
  const changeFormat = (value: string) => {
    setFormatFilter(value);
    if (value === "E-book") setOwnershipFilter("All");
  };

  const rows = [
    { label: "Format", allLabel: "All formats", options: FORMAT_FILTERS, value: formatFilter, onChange: changeFormat },
    { label: "Status", allLabel: "Any status", options: READING_FILTERS, value: readingFilter, onChange: setReadingFilter },
    {
      label: "Ownership",
      allLabel: "Any",
      options: OWNERSHIP_FILTERS,
      value: ownershipFilter,
      onChange: setOwnershipFilter,
      disabled: formatFilter === "E-book",
    },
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
                  accessibilityLabel={filtering ? `Filters, ${activeCount} active` : "Filters"}
                  accessibilityState={{ expanded: filtersOpen }}
                  style={[styles.filterButton, filtersOpen && { backgroundColor: C.navy, borderColor: C.navy }]}
                >
                  <SlidersHorizontal size={18} color={filtersOpen ? C.white : C.navy} />
                  {filtering ? (
                    <View style={styles.badge} importantForAccessibility="no-hide-descendants">
                      <AppText size={10} weight="bold" color={C.white}>
                        {activeCount}
                      </AppText>
                    </View>
                  ) : null}
                </Pressable>
              </View>
              {filtersOpen ? (
                <View style={styles.panel}>
                  <View style={styles.panelHeader}>
                    <AppText size={12} weight="semibold" color={C.muted}>
                      FILTER BY
                    </AppText>
                    {filtering ? (
                      <Pressable onPress={clearFilters} hitSlop={12} accessibilityRole="button">
                        <AppText size={13} weight="semibold" color={C.orange}>
                          Clear all
                        </AppText>
                      </Pressable>
                    ) : null}
                  </View>
                  {rows.map((row) => (
                    <View key={row.label} style={styles.filterRow}>
                      <AppText size={13} weight="medium" style={styles.filterLabel}>
                        {row.label}
                      </AppText>
                      <View style={{ flex: 1 }}>
                        <SelectField
                          label={row.label}
                          sheetTitle={row.label}
                          placeholder={row.allLabel}
                          value={row.value}
                          disabled={row.disabled}
                          options={row.options.map((o) => ({ value: o, label: o === "All" ? row.allLabel : o }))}
                          onChange={(v) => row.onChange(v || "All")}
                        />
                      </View>
                    </View>
                  ))}
                  {formatFilter === "E-book" ? (
                    <AppText size={12} color={C.muted}>
                      Ownership applies to physical books only.
                    </AppText>
                  ) : null}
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
              <View>
                <EmptyState icon={Search} title="No books match" subtitle="Try a different search or filter." />
                {filtering ? (
                  <View style={{ alignItems: "center" }}>
                    <Button label="Clear filters" variant="outline" onPress={clearFilters} />
                  </View>
                ) : null}
              </View>
            )
          }
        />
      )}
    </Screen>
  );
}

/** Open/close the filter panel with one short height + fade transition; instant when "reduce motion" is on. */
function useFilterPanel() {
  const [open, setOpen] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => sub.remove();
  }, []);

  const toggle = () => {
    if (!reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.create(200, "easeInEaseOut", "opacity"));
    setOpen((o) => !o);
  };

  return { open, toggle };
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
  badge: {
    position: "absolute",
    top: -6,
    right: -6,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: C.orange,
    borderWidth: 2,
    borderColor: C.white,
    alignItems: "center",
    justifyContent: "center",
  },
  panel: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.tan,
    borderRadius: radius.lg,
    padding: 12,
    gap: 10,
  },
  panelHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  filterRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  filterLabel: { width: 80 },
  searchIcon: { position: "absolute", left: 12, zIndex: 1 },
});
