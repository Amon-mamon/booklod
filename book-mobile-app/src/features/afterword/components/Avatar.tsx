import { View } from "react-native";
import { Image } from "expo-image";
import { AppText } from "@/components/ui/AppText";
import { C } from "@/theme";
import { avatarSource } from "../utils";

/** Profile photo, or the first letter of the name on a soft green circle. */
export function Avatar({ name, photoUrl, size = 36 }: { name: string; photoUrl: string; size?: number }) {
  const uri = avatarSource(photoUrl);
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.greenT, overflow: "hidden", alignItems: "center", justifyContent: "center" }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" cachePolicy="disk" />
      ) : (
        <AppText weight="semibold" size={size * 0.42} color={C.green}>
          {(name.trim()[0] || "B").toUpperCase()}
        </AppText>
      )}
    </View>
  );
}
