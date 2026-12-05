import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Lock } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { C, radius } from "@/theme";
import type { BookloadProfile } from "@/types/bookload";
import { readOnlyMessage, type UpgradeReason } from "../plan";

export const openPaywall = () => router.push("/premium");

/** Inline notice for Read-Only Mode with a "Get Premium" button. */
export function ReadOnlyNotice({ profile, compact }: { profile: Pick<BookloadProfile, "retentionEndsAt">; compact?: boolean }) {
  return (
    <View accessibilityRole="alert" style={styles.notice}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Lock size={15} color={C.orange} style={{ marginTop: 2 }} />
        <AppText size={12} style={{ flex: 1, lineHeight: 18 }}>
          {compact ? "Your library is read-only. Get Bookload Premium to add or edit books again." : readOnlyMessage(profile)}
        </AppText>
      </View>
      <Button label="Get Premium" small pill onPress={openPaywall} style={styles.cta} />
    </View>
  );
}

/** Inline notice shown on Add Book when the library is full. */
export function LimitNotice({ bookLimit, premium }: { bookLimit: number; premium: boolean }) {
  return (
    <View accessibilityRole="alert" style={styles.notice}>
      <AppText size={12} style={{ lineHeight: 18 }}>
        {`You've reached your plan's limit of ${bookLimit} books.`}{" "}
        {premium ? "Add permanent book slots to keep adding." : "Get Bookload Premium for up to 100 books."}
      </AppText>
      <Button label={premium ? "Get more slots" : "Get Premium"} small pill onPress={openPaywall} style={styles.cta} />
    </View>
  );
}

/**
 * Shown when the API answers `read_only` or `book_limit_reached`.
 * `message` is the API's own error.message.
 */
export function UpgradeSheet({
  reason,
  message,
  premium,
  onClose,
}: {
  reason: UpgradeReason | null;
  message: string;
  premium: boolean;
  onClose: () => void;
}) {
  const moreSlots = reason === "book_limit_reached" && premium;
  return (
    <Sheet visible={reason !== null} onClose={onClose}>
      <View style={styles.icon}>
        <Lock size={18} color={C.orange} />
      </View>
      <AppText weight="semibold" size={16} style={{ marginBottom: 8 }}>
        {reason === "read_only" ? "Your library is read-only" : "Your library is full"}
      </AppText>
      <AppText color={C.muted} style={{ lineHeight: 21 }}>
        {message}
      </AppText>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 20 }}>
        <Button label="Not now" variant="outline" onPress={onClose} style={{ flex: 1 }} />
        <Button
          label={moreSlots ? "Get more slots" : "Get Premium"}
          onPress={() => {
            onClose();
            openPaywall();
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  notice: { backgroundColor: C.orangeT, borderRadius: radius.md, padding: 12, marginBottom: 12 },
  cta: { alignSelf: "flex-start", marginTop: 10, minHeight: 44 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.orangeT,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
});
