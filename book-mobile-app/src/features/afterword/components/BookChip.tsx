import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { Book } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { C, radius } from "@/theme";
import type { AfterwordBook } from "@/types/booklod";
import { coverUrl } from "../utils";

/** The book a post is about: cover (if any), title and author. */
export function BookChip({ book, style, right }: { book: AfterwordBook; style?: StyleProp<ViewStyle>; right?: ReactNode }) {
  const uri = coverUrl(book.coverId, "M");
  return (
    <View style={[styles.box, style]}>
      <View style={styles.cover}>
        {uri ? <Image source={{ uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <Book size={18} color={C.muted} />}
      </View>
      <View style={{ flex: 1 }}>
        <AppText weight="semibold" numberOfLines={2}>
          {book.title}
        </AppText>
        {book.author ? (
          <AppText size={12} color={C.muted} numberOfLines={1} style={{ marginTop: 2 }}>
            {book.author}
          </AppText>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: radius.md, backgroundColor: C.cream },
  cover: { width: 44, height: 62, borderRadius: 6, backgroundColor: C.tan, overflow: "hidden", alignItems: "center", justifyContent: "center" },
});
