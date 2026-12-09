import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { CheckCircle2, Search, X } from "lucide-react-native";
import { booksApi } from "@/api/endpoints";
import { errorMessage } from "@/api/client";
import { AppText } from "@/components/ui/AppText";
import { TextField } from "@/components/ui/TextField";
import { C, radius } from "@/theme";
import type { AfterwordBook } from "@/types/booklod";
import { BookChip } from "./BookChip";

const MIN_CHARS = 2;
const DEBOUNCE_MS = 400;
type SearchState = "idle" | "searching" | "results" | "empty" | "error";

/**
 * "Select a book" field: debounced Open Library search (title or author) via
 * the Booklod API. Results show only title and author; one book can be picked.
 */
export function BookPicker({ value, onChange }: { value: AfterwordBook | null; onChange: (book: AfterwordBook | null) => void }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>("idle");
  const [results, setResults] = useState<AfterwordBook[]>([]);
  const [error, setError] = useState("");
  const q = query.trim();
  const active = q.length >= MIN_CHARS;

  useEffect(() => {
    if (!active) return;
    let live = true;
    const timer = setTimeout(async () => {
      setState("searching");
      try {
        const { results: found } = await booksApi.works(q);
        if (!live) return;
        setResults(found);
        setState(found.length ? "results" : "empty");
      } catch (e) {
        if (!live) return;
        setError(errorMessage(e, "Couldn't search for books right now."));
        setState("error");
      }
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, active]);

  const shown: SearchState = active ? state : "idle";

  return (
    <View>
      <AppText weight="medium" size={14} style={{ marginBottom: 6 }}>
        Select a book <AppText color={C.orange}>*</AppText>
      </AppText>
      <View style={{ justifyContent: "center" }}>
        <Search size={16} color={C.muted} style={styles.searchIcon} />
        <TextField
          value={query}
          onChangeText={setQuery}
          placeholder="Search book title or author..."
          accessibilityLabel="Search book title or author"
          autoCorrect={false}
          returnKeyType="search"
          style={{ paddingLeft: 36, paddingRight: 36 }}
        />
        {shown === "searching" ? (
          <ActivityIndicator size="small" color={C.green} style={styles.trailing} />
        ) : query ? (
          <Pressable onPress={() => setQuery("")} hitSlop={8} style={styles.trailing} accessibilityRole="button" accessibilityLabel="Clear search">
            <X size={16} color={C.muted} />
          </Pressable>
        ) : null}
      </View>

      {shown === "results" ? (
        <View style={styles.list}>
          {results.map((book, index) => {
            const selected = value?.key === book.key;
            return (
              <Pressable
                key={book.key}
                onPress={() => onChange(selected ? null : book)}
                style={[styles.result, index > 0 && styles.divider, selected && { backgroundColor: C.greenT }]}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
              >
                <View style={{ flex: 1 }}>
                  <AppText weight="medium" numberOfLines={1}>
                    {book.title}
                  </AppText>
                  {book.author ? (
                    <AppText size={12} color={C.muted} numberOfLines={1}>
                      {book.author}
                    </AppText>
                  ) : null}
                </View>
                {selected ? <CheckCircle2 size={18} color={C.green} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {shown === "empty" ? (
        <AppText size={12} color={C.muted} style={styles.note}>
          No books found for “{q}”. Try another title or author.
        </AppText>
      ) : null}
      {shown === "error" ? (
        <AppText size={12} color={C.danger} style={styles.note}>
          {error}
        </AppText>
      ) : null}
      {!active && q.length > 0 ? (
        <AppText size={12} color={C.subtle} style={styles.note}>
          Keep typing to search…
        </AppText>
      ) : null}

      {value ? (
        <BookChip
          book={value}
          style={{ marginTop: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.tan }}
          right={
            <Pressable onPress={() => onChange(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove selected book">
              <X size={18} color={C.muted} />
            </Pressable>
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  searchIcon: { position: "absolute", left: 12, zIndex: 1 },
  trailing: { position: "absolute", right: 12 },
  list: { marginTop: 8, borderWidth: 1, borderColor: C.tan, borderRadius: radius.md, backgroundColor: C.white, overflow: "hidden" },
  result: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: C.tan },
  note: { marginTop: 8 },
});
