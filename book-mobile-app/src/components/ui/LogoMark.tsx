import Svg, { Rect } from "react-native-svg";
import { View } from "react-native";
import { C } from "@/theme";
import { AppText } from "./AppText";

/** Same three-book logo as the web app (book-app/app/components/ui/LogoMark.tsx); colors are the logo's own. */
export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={(size * 1340) / 1400} viewBox="300 330 1400 1340" fill="none" accessibilityElementsHidden>
      <Rect x="396" y="348" width="322" height="1200" rx="92" fill="#000000" />
      <Rect x="490" y="400" width="129" height="60" rx="30" fill="#FFFFFF" />
      <Rect x="779" y="343" width="321" height="1200" rx="92" fill="#5C826D" />
      <Rect x="873" y="395" width="130" height="60" rx="30" fill="#FFFFFF" />
      <Rect x="1218.3" y="420.1" width="306" height="1106" rx="92" fill="#F37449" transform="rotate(-9.84 1371.3 973.1)" />
      <Rect x="1219.8" y="469.3" width="128" height="64" rx="32" fill="#FFFFFF" transform="rotate(-9.84 1283.8 501.3)" />
      <Rect x="313" y="1585" width="1374" height="71" rx="35.5" fill="#000000" />
    </Svg>
  );
}

export function Wordmark({ size = 18 }: { size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }} accessibilityRole="header" accessibilityLabel="Bookload">
      <LogoMark size={30} />
      <AppText weight="bold" size={size}>
        Book<AppText weight="bold" size={size} color={C.green}>l</AppText>
        <AppText weight="bold" size={size} color={C.orange}>od</AppText>
      </AppText>
    </View>
  );
}
