import { StyleSheet, View } from "react-native";
import { Sparkles } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/primitives";
import { C } from "@/theme";
import type { BookloadProfile } from "@/types/bookload";
import { isPremiumActive, planTimingLine } from "../plan";
import { openPaywall, ReadOnlyNotice } from "./UpgradePrompt";

/** Plan name, usage, renewal/expiry and the way to the paywall. Sits at the top of a Card. */
export function PlanCard({ profile, bookCount }: { profile: BookloadProfile; bookCount: number | undefined }) {
  const premium = isPremiumActive(profile);
  const status = profile.readOnly
    ? { label: "Expired", bg: C.dangerT, fg: C.danger }
    : profile.planStatus === "canceled"
      ? { label: "Won't renew", bg: C.orangeT, fg: C.navy }
      : { label: "Active", bg: C.greenT, fg: C.green };

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <View style={styles.name}>
          {profile.plan === "premium" ? <Sparkles size={14} color={C.orange} /> : null}
          <AppText weight="semibold" color={profile.plan === "premium" ? C.orange : C.navy} numberOfLines={1} style={{ flexShrink: 1 }}>
            {profile.planName}
          </AppText>
        </View>
        <Pill color={status.bg} textColor={status.fg}>
          {status.label}
        </Pill>
      </View>

      <AppText style={{ marginTop: 10 }} accessibilityLabel={`${bookCount ?? "unknown"} of ${profile.bookLimit} books used`}>
        <AppText weight="semibold">{bookCount ?? "–"}</AppText>
        {` / ${profile.bookLimit} books`}
      </AppText>
      {profile.extraSlots > 0 ? (
        <AppText size={12} color={C.muted} style={{ marginTop: 2 }}>
          {premium
            ? `Includes ${profile.extraSlots} permanent extra slots.`
            : `${profile.extraSlots} permanent extra slots apply again while Premium is active.`}
        </AppText>
      ) : null}
      <AppText size={12} color={C.muted} style={{ marginTop: 2 }}>
        {planTimingLine(profile)}
      </AppText>

      {profile.readOnly ? (
        <View style={{ marginTop: 12 }}>
          <ReadOnlyNotice profile={profile} />
        </View>
      ) : premium ? (
        <Button label="Manage plan & slots" variant="outline" pill small onPress={openPaywall} style={styles.cta} />
      ) : (
        <>
          <AppText size={12} color={C.muted} style={{ marginTop: 8 }}>
            Bookload Premium: up to 100 books, cloud backup and sync, for a year.
          </AppText>
          <Button label="Get Premium" pill small onPress={openPaywall} style={styles.cta} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  cta: { alignSelf: "flex-start", marginTop: 12, minHeight: 44 },
});
