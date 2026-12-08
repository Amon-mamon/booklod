import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { C, radius } from "@/theme";

/** Entry point to the recap, at the top of the Digest. */
export function RecapCard() {
  return (
    <View style={styles.card}>
      <AppText weight="semibold" size={18} color={C.cream} accessibilityRole="header">
        Your Year in Books
      </AppText>
      <AppText color={C.tan} style={{ marginTop: 2, marginBottom: 16 }}>
        Your reading journey so far.
      </AppText>
      <Button label="View My Recap" onPress={() => router.push("/recap")} pill style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: C.navy, borderRadius: radius.lg, padding: 20, marginBottom: 24 },
  button: { alignSelf: "flex-start", minHeight: 44, paddingHorizontal: 20 },
});
