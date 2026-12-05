import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Check, Sparkles } from "lucide-react-native";
import { errorMessage } from "@/api/client";
import { env } from "@/config/env";
import { BackHeader, Screen } from "@/components/layout/Screen";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Banner, Card, LoadingView, SectionHeading } from "@/components/ui/primitives";
import { useLibrary } from "@/features/library/hooks/useLibrary";
import { formatPrice, usePlans, useProfile } from "@/features/profile/hooks/useProfile";
import { manageSubscriptions, purchasesAvailable, PURCHASES_UNAVAILABLE_MESSAGE, type PurchaseItem } from "@/lib/purchases";
import { useToast } from "@/providers/ToastProvider";
import { C, radius } from "@/theme";
import type { BookloadProfile } from "@/types/bookload";
import { useStoreCatalog, usePurchase, useRestorePurchases } from "../hooks/useBilling";
import { isPremiumActive, planTimingLine } from "../plan";
import { ReadOnlyNotice } from "../components/UpgradePrompt";

// docs/01-pricing.md. The server's plan features (admin-editable) win when present.
const PREMIUM_BENEFITS = [
  "Up to 100 saved books",
  "Cloud storage and backup",
  "Cross-device synchronization",
  "Save book-cover images",
  "Reading progress and history",
  "Personal notes and ratings",
  "Library sharing and all available reading features",
];

const STORE_ACCOUNT = Platform.OS === "android" ? "Google Play" : "App Store";

export function PaywallScreen() {
  const { data: profile, isLoading, error, refetch } = useProfile();
  return (
    <Screen>
      <BackHeader title="Bookload Premium" />
      {isLoading ? (
        <LoadingView />
      ) : !profile ? (
        <Banner message={errorMessage(error, "Unable to load your plan.")} onRetry={refetch} />
      ) : (
        <PaywallContent profile={profile} />
      )}
    </Screen>
  );
}

function PaywallContent({ profile }: { profile: BookloadProfile }) {
  const toast = useToast();
  const { data: library } = useLibrary();
  const { data: plans } = usePlans();
  const catalog = useStoreCatalog();
  const purchase = usePurchase();
  const restorePurchases = useRestorePurchases();
  const premium = isPremiumActive(profile);
  const busy = purchase.isPending || restorePurchases.isPending;

  const premiumPlan = plans?.find((p) => p.id === "premium");
  const benefits = premiumPlan?.features.length ? premiumPlan.features : PREMIUM_BENEFITS;
  const pkg = catalog.data?.premium ?? null;
  // Store price is what's charged; the catalogue price is only a fallback for display.
  const price = pkg?.product.priceString ?? (premiumPlan ? formatPrice(premiumPlan) : "₱149");

  async function runPurchase(item: PurchaseItem, success: string) {
    try {
      const result = await purchase.mutateAsync(item);
      if (result) toast(success);
    } catch (e) {
      toast(errorMessage(e, "The purchase didn't go through."), "error");
    }
  }

  async function runRestore() {
    try {
      await restorePurchases.mutateAsync();
      toast("Purchases restored");
    } catch (e) {
      toast(errorMessage(e, "Couldn't restore purchases."), "error");
    }
  }

  async function runManage() {
    try {
      await manageSubscriptions();
    } catch (e) {
      toast(errorMessage(e, "Couldn't open subscription settings."), "error");
    }
  }

  const openWeb = (path: string) => WebBrowser.openBrowserAsync(`${env.webUrl}${path}`);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      {/* Current plan */}
      <Card style={styles.current}>
        <AppText size={12} color={C.muted}>
          Current plan
        </AppText>
        <AppText weight="semibold" style={{ marginTop: 2 }}>
          {`${profile.planName} · ${library ? library.books.length : "–"} / ${profile.bookLimit} books`}
        </AppText>
        <AppText size={12} color={C.muted} style={{ marginTop: 2 }}>
          {planTimingLine(profile)}
        </AppText>
      </Card>
      {profile.readOnly ? <ReadOnlyNotice profile={profile} /> : null}

      {!purchasesAvailable ? (
        <Banner tone="info" message={`${PURCHASES_UNAVAILABLE_MESSAGE} Install Bookload from the App Store or Google Play to subscribe.`} />
      ) : catalog.error ? (
        <Banner message={errorMessage(catalog.error, "Couldn't load prices from the store.")} onRetry={() => void catalog.refetch()} />
      ) : null}

      {/* Premium */}
      <Card style={styles.premium}>
        <View style={styles.premiumHeader}>
          <Sparkles size={16} color={C.orange} />
          <AppText weight="bold" size={18}>
            Bookload Premium
          </AppText>
        </View>
        <AppText weight="semibold" size={16} style={{ marginTop: 4 }}>
          {`${price}/year`}
          <AppText size={12} color={C.muted}>
            {"  annual subscription"}
          </AppText>
        </AppText>

        <View style={{ gap: 8, marginTop: 14 }}>
          {benefits.map((b) => (
            <View key={b} style={{ flexDirection: "row", gap: 8 }}>
              <Check size={15} color={C.green} style={{ marginTop: 2 }} />
              <AppText style={{ flex: 1 }}>{b}</AppText>
            </View>
          ))}
        </View>

        <View style={{ marginTop: 16 }}>
          {premium ? (
            <AppText size={12} color={C.green} weight="medium">
              {profile.planStatus === "canceled"
                ? `Premium is active but won't renew. Turn auto-renew back on in Manage Subscription.`
                : "You're on Bookload Premium."}
            </AppText>
          ) : !purchasesAvailable ? null : catalog.isLoading ? (
            <ActivityIndicator color={C.green} style={{ paddingVertical: 12 }} />
          ) : pkg ? (
            <Button
              label={profile.plan === "premium" ? `Renew for ${price}/year` : `Subscribe for ${price}/year`}
              onPress={() => runPurchase({ kind: "premium", pkg }, "Welcome to Bookload Premium!")}
              loading={purchase.isPending && purchase.variables?.kind === "premium"}
              disabled={busy}
            />
          ) : catalog.data ? (
            <AppText size={12} color={C.muted}>
              Premium isn&apos;t available to buy right now. Please try again later.
            </AppText>
          ) : null}
        </View>

        <AppText size={11} color={C.muted} style={{ marginTop: 12, lineHeight: 16 }}>
          {`${price}/year, renews automatically unless cancelled at least 24 hours before the end of the period. Payment is charged to your ${STORE_ACCOUNT} account. Manage or cancel it anytime in your ${STORE_ACCOUNT} account settings.`}
        </AppText>
      </Card>

      {/* Slot packs */}
      <SectionHeading>Permanent Library Expansion</SectionHeading>
      <Card style={styles.slots}>
        <AppText size={12} color={C.muted} style={{ lineHeight: 18 }}>
          One-time purchases. Slots don&apos;t expire and are added to your Premium capacity. An active Premium subscription is required to use them.
        </AppText>
        {profile.extraSlots > 0 ? (
          <AppText size={12} weight="medium" style={{ marginTop: 6 }}>
            {`You have ${profile.extraSlots} permanent extra slots.`}
          </AppText>
        ) : null}
        {!premium ? (
          <View style={styles.info}>
            <AppText size={12}>Get Premium first. Extra slots can only be bought, and only count, while Premium is active.</AppText>
          </View>
        ) : null}

        <View style={{ marginTop: 12, gap: 10 }}>
          {!purchasesAvailable ? null : catalog.isLoading ? (
            <ActivityIndicator color={C.green} />
          ) : catalog.data && catalog.data.slotPacks.length === 0 ? (
            <AppText size={12} color={C.muted}>
              Slot packs aren&apos;t available to buy right now.
            </AppText>
          ) : (
            catalog.data?.slotPacks.map(({ product, slots }) => (
              <View key={product.identifier} style={styles.packRow}>
                <View style={{ flex: 1 }}>
                  <AppText weight="medium">{`+${slots} permanent book slots`}</AppText>
                  <AppText size={12} color={C.muted}>
                    {`${product.priceString} · one-time purchase`}
                  </AppText>
                </View>
                <Button
                  label="Buy"
                  small
                  pill
                  variant="green"
                  accessibilityLabel={`Buy ${slots} permanent book slots for ${product.priceString}`}
                  onPress={() => runPurchase({ kind: "slots", product }, `${slots} book slots added`)}
                  loading={purchase.isPending && purchase.variables?.kind === "slots" && purchase.variables.product.identifier === product.identifier}
                  disabled={!premium || busy}
                  style={{ minHeight: 44, minWidth: 72 }}
                />
              </View>
            ))
          )}
        </View>
      </Card>

      {/* Store actions */}
      <View style={{ gap: 8, marginTop: 4 }}>
        {purchasesAvailable ? (
          <Button label="Restore Purchases" variant="outline" onPress={runRestore} loading={restorePurchases.isPending} disabled={busy} />
        ) : null}
        <Button label="Manage Subscription" variant="outline" onPress={runManage} />
      </View>

      {/* Legal (store requirement) */}
      <View style={styles.legal}>
        <LegalLink label="Terms of Service" onPress={() => openWeb("/terms")} />
        <AppText size={12} color={C.muted}>
          ·
        </AppText>
        <LegalLink label="Privacy Policy" onPress={() => openWeb("/privacy")} />
      </View>
    </ScrollView>
  );
}

function LegalLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={styles.legalLink} hitSlop={4}>
      <AppText size={12} weight="medium" color={C.green} style={{ textDecorationLine: "underline" }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  current: { padding: 14, marginBottom: 12 },
  premium: { padding: 16, marginBottom: 20, borderColor: C.orange },
  premiumHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  slots: { padding: 16, marginBottom: 16 },
  info: { backgroundColor: C.orangeT, borderRadius: radius.sm, padding: 10, marginTop: 10 },
  packRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  legal: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 16 },
  legalLink: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
});
