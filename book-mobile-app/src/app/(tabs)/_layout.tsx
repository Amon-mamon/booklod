import { Pressable, StyleSheet, View } from "react-native";
import { Tabs, router } from "expo-router";
import { BarChart2, Bell, Library, Plus, User } from "lucide-react-native";
import { C, fonts } from "@/theme";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.orange,
        tabBarInactiveTintColor: C.subtle,
        tabBarStyle: { backgroundColor: C.white, borderTopColor: C.tan, overflow: "visible" },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        sceneStyle: { backgroundColor: C.cream },
      }}
    >
      <Tabs.Screen name="library" options={{ title: "Library", tabBarIcon: ({ color }) => <Library size={19} color={color} /> }} />
      <Tabs.Screen name="digest" options={{ title: "Digest", tabBarIcon: ({ color }) => <BarChart2 size={19} color={color} /> }} />
      {/* Not a real tab: the floating button opens the Add Book screen on top. */}
      <Tabs.Screen name="add" options={{ title: "Add Book", tabBarButton: () => <AddBookButton /> }} />
      <Tabs.Screen name="notifications" options={{ title: "Notifications", tabBarIcon: ({ color }) => <Bell size={19} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: ({ color }) => <User size={19} color={color} /> }} />
    </Tabs>
  );
}

function AddBookButton() {
  return (
    <View style={styles.slot}>
      <Pressable
        onPress={() => router.push("/books/new")}
        accessibilityRole="button"
        accessibilityLabel="Add book"
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.85 }]}
      >
        <Plus size={28} color={C.white} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { flex: 1, alignItems: "center" },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    marginTop: -22,
    backgroundColor: C.orange,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
    borderColor: C.cream,
    shadowColor: C.navy,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
