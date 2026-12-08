import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { errorMessage } from "@/api/client";
import { Banner, LoadingView } from "@/components/ui/primitives";
import { C } from "@/theme";
import { RecapViewer } from "../components/RecapViewer";
import { useRecap } from "../hooks/useRecap";

/** "Your Year in Books", full screen over the tabs. */
export function RecapScreen() {
  const { data, error, isFetching, refetch } = useRecap();
  const insets = useSafeAreaInsets();

  let body: ReactNode;
  if (data) body = <RecapViewer recap={data} />;
  else if (isFetching || !error) body = <LoadingView />;
  else {
    body = (
      <View style={styles.error}>
        <Banner message={errorMessage(error, "Unable to load your recap.")} onRetry={() => void refetch()} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {body}
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/digest"))}
        accessibilityRole="button"
        accessibilityLabel="Close recap"
        style={[styles.close, { top: insets.top + 4 }]}
      >
        <X size={22} color={C.navy} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.cream },
  error: { flex: 1, justifyContent: "center", paddingHorizontal: 24 },
  close: { position: "absolute", left: 8, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
