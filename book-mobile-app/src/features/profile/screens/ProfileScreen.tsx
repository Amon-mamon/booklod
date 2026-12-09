import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { Camera, FileText, Flag, HelpCircle, Info, LogOut, Shield, ShieldCheck } from "lucide-react-native";
import { errorMessage } from "@/api/client";
import { env } from "@/config/env";
import { AppHeader, Screen } from "@/components/layout/Screen";
import { AppText } from "@/components/ui/AppText";
import { Banner, Card, LoadingView, Pill, SectionHeading, Toggle } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { PlanCard } from "@/features/billing/components/PlanCard";
import { useLibrary } from "@/features/library/hooks/useLibrary";
import { pickCompressedImage } from "@/lib/images";
import { describeAuthError } from "@/features/auth/auth-errors";
import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/providers/ToastProvider";
import { C, radius } from "@/theme";
import type { BooklodProfile } from "@/types/booklod";
import { NavRow, ToggleRow } from "../components/Rows";
import { DeleteDataSheet, SupportSheet, type SupportView } from "../components/ProfileSheets";
import { useAppSettings, useDeleteAccountData, useIsAdmin, useProfile, useShareShelf, useUpdateProfile } from "../hooks/useProfile";
import { NAME_MAX, nameHint, nameProblem } from "../name-rules";

type SheetName = "delete" | "support" | "signout" | null;

export function ProfileScreen() {
  const { data: profile, isLoading, error, refetch } = useProfile();
  return (
    <Screen>
      <AppHeader />
      {isLoading ? (
        <LoadingView />
      ) : !profile ? (
        <Banner message={errorMessage(error, "Unable to load your profile.")} onRetry={refetch} />
      ) : (
        <ProfileContent profile={profile} />
      )}
    </Screen>
  );
}

function ProfileContent({ profile }: { profile: BooklodProfile }) {
  const toast = useToast();
  const { signOut } = useAuth();
  const updateProfile = useUpdateProfile();
  const share = useShareShelf();
  const deleteData = useDeleteAccountData();

  const [sheet, setSheet] = useState<SheetName>(null);
  const [supportView, setSupportView] = useState<SupportView>("help");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(profile.name);
  const [nameError, setNameError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const isAdmin = useIsAdmin();
  const { data: settings } = useAppSettings();
  const { data: library } = useLibrary();

  async function update(patch: Parameters<typeof updateProfile.mutateAsync>[0], success?: string) {
    try {
      await updateProfile.mutateAsync(patch);
      if (success) toast(success);
    } catch (e) {
      toast(errorMessage(e, "Unable to update your profile."), "error");
      throw e;
    }
  }

  async function changePhoto() {
    setUploading(true);
    try {
      const dataUrl = await pickCompressedImage();
      if (dataUrl) await update({ photoUrl: dataUrl }, "Profile photo updated");
    } catch (e) {
      if (!(e instanceof Error && e.name === "ApiRequestError")) toast(errorMessage(e, "Couldn't process that image."), "error");
    } finally {
      setUploading(false);
    }
  }

  // Same rule as the name step and the API: 2-40 characters, no "@".
  async function saveName() {
    if (updateProfile.isPending) return;
    const trimmed = nameDraft.trim();
    const problem = nameProblem(trimmed);
    if (problem) {
      setNameError(problem);
      return;
    }
    if (trimmed === profile.name) {
      setEditingName(false);
      return;
    }
    setNameError("");
    try {
      await updateProfile.mutateAsync({ name: trimmed });
      setEditingName(false);
      toast("Name updated");
    } catch (e) {
      setNameError(errorMessage(e, "Unable to update your profile."));
    }
  }

  // Server error after a save, otherwise the live check.
  const shownNameError = nameError || nameProblem(nameDraft);

  async function runShare(action: "publish" | "stop", success: string) {
    try {
      await share.mutateAsync(action);
      toast(success);
    } catch (e) {
      toast(errorMessage(e, "Unable to update shelf sharing."), "error");
    }
  }

  async function copyCode() {
    await Clipboard.setStringAsync(profile.shareCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut(); // AuthProvider clears the cache when the session ends
    } catch (e) {
      toast(describeAuthError(e, "We couldn't sign you out. Please try again.").message, "error");
      setSigningOut(false);
    }
  }

  async function handleDelete() {
    await deleteData.mutateAsync();
    setSheet(null);
    await signOut().catch(() => {});
  }

  function openSupport(view: SupportView) {
    setSupportView(view);
    setSheet("support");
  }

  const openWeb = (path: string) => WebBrowser.openBrowserAsync(`${env.webUrl}${path}`);
  const notif = profile.notifications;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <AppText weight="semibold" size={20} style={{ marginBottom: 20 }}>
        Profile
      </AppText>

      {/* Summary */}
      <Card style={styles.summary}>
        <Pressable onPress={changePhoto} disabled={uploading} accessibilityRole="button" accessibilityLabel="Change profile photo">
          <Avatar profile={profile} size={64} loading={uploading} />
          <View style={styles.cameraBadge}>
            <Camera size={11} color="white" />
          </View>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText weight={profile.name ? "semibold" : "medium"} color={profile.name ? C.navy : C.muted} numberOfLines={1}>
            {profile.name || "Add your name"}
          </AppText>
          <Pill color={C.navyT} textColor={C.navy} style={{ marginTop: 6 }}>
            Signed in with {profile.provider}
          </Pill>
        </View>
      </Card>

      {/* Plan */}
      <SectionHeading>Plan</SectionHeading>
      <Card style={[styles.group, { backgroundColor: C.white }]}>
        <View style={styles.divider}>
          <PlanCard profile={profile} bookCount={library?.books.length} />
        </View>
        <View style={[{ padding: 16 }, styles.divider]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <AppText color={profile.canShare ? C.navy : C.muted}>Share Your Shelf</AppText>
              <AppText size={12} color={C.muted} style={{ marginTop: 2 }}>
                {profile.canShare
                  ? "Invite-only — only people you give the code to can view it."
                  : "Sharing is available while your plan is active. Get Premium to share your shelf again."}
              </AppText>
            </View>
            <Toggle
              label="Share Your Shelf"
              value={profile.canShare && profile.shareEnabled}
              disabled={!profile.canShare || share.isPending}
              onChange={() => runShare(profile.shareEnabled ? "stop" : "publish", profile.shareEnabled ? "Shelf sharing turned off" : "Shelf sharing turned on")}
            />
          </View>
          {profile.canShare && profile.shareEnabled && profile.shareCode ? (
            <View style={styles.codeBox}>
              <AppText weight="bold" selectable style={{ flex: 1, letterSpacing: 1 }}>
                {profile.shareCode}
              </AppText>
              <View style={{ flexDirection: "row", gap: 14 }}>
                <Pressable onPress={() => runShare("publish", "Shared shelf refreshed")} disabled={share.isPending} hitSlop={8} accessibilityRole="button" accessibilityLabel="Refresh share code">
                  <AppText weight="medium" size={12} color={C.green}>
                    {share.isPending ? "…" : "Refresh"}
                  </AppText>
                </Pressable>
                <Pressable onPress={copyCode} hitSlop={8} accessibilityRole="button" accessibilityLabel="Copy share code">
                  <AppText weight="medium" size={12} color={C.green}>
                    {copied ? "Copied!" : "Copy"}
                  </AppText>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
        <NavRow label="View a Shared Shelf" onPress={() => router.push("/shared-shelf")} last />
      </Card>

      {/* Profile */}
      <SectionHeading>Profile</SectionHeading>
      <Card style={styles.group}>
        {editingName ? (
          <View style={[styles.nameEditBlock, styles.divider]}>
            <View style={styles.nameEdit}>
              <TextField
                autoFocus
                value={nameDraft}
                onChangeText={(text) => {
                  setNameDraft(text);
                  setNameError("");
                }}
                placeholder="Add your name"
                onSubmitEditing={saveName}
                returnKeyType="done"
                maxLength={NAME_MAX * 2 + 20}
                accessibilityLabel="Name"
                style={{ flex: 1, borderWidth: 0, paddingHorizontal: 0 }}
              />
              {updateProfile.isPending ? (
                <ActivityIndicator size="small" color={C.green} />
              ) : (
                <Pressable onPress={saveName} hitSlop={12} accessibilityRole="button" accessibilityLabel="Save name">
                  <AppText weight="semibold" size={12} color={C.green}>
                    Save
                  </AppText>
                </Pressable>
              )}
            </View>
            <AppText
              size={12}
              color={shownNameError ? C.danger : C.muted}
              accessibilityRole={nameError ? "alert" : undefined}
              accessibilityLiveRegion="polite"
              style={{ paddingBottom: 8 }}
            >
              {shownNameError ? `${shownNameError} ` : ""}
              {nameHint(nameDraft)}
            </AppText>
          </View>
        ) : (
          <NavRow
            label="Name"
            value={profile.name || "Add your name"}
            onPress={() => {
              setNameDraft(profile.name);
              setNameError("");
              setEditingName(true);
            }}
          />
        )}
        <NavRow label="Profile Photo" value={<Avatar profile={profile} size={28} />} onPress={changePhoto} last />
      </Card>

      {/* Notifications */}
      <SectionHeading>Notifications</SectionHeading>
      <Card style={styles.group}>
        <ToggleRow label="Reading Reminders" hint="Nudges about books you're currently reading" value={notif.readingReminders} onChange={() => update({ notifications: { readingReminders: !notif.readingReminders } }).catch(() => {})} />
        <ToggleRow label="Book Updates" hint="Important updates about your library" value={notif.bookUpdates} onChange={() => update({ notifications: { bookUpdates: !notif.bookUpdates } }).catch(() => {})} />
        <ToggleRow label="Product Updates" hint="New features and announcements" value={notif.productUpdates} onChange={() => update({ notifications: { productUpdates: !notif.productUpdates } }).catch(() => {})} last />
      </Card>

      <SectionHeading>Feedback & Support</SectionHeading>
      <Card style={styles.group}>
        <NavRow icon={HelpCircle} label="Help & Support" onPress={() => openSupport("help")} />
        <NavRow icon={Flag} label="Report a problem or share an idea" onPress={() => openSupport("report")} last />
      </Card>

      <SectionHeading>About</SectionHeading>
      <Card style={styles.group}>
        <NavRow icon={Info} label="About Booklod" onPress={() => openWeb("/about")} />
        <NavRow icon={Shield} label="Privacy Policy" onPress={() => openWeb("/privacy")} />
        <NavRow icon={FileText} label="Terms of Service" onPress={() => openWeb("/terms")} last />
      </Card>

      {isAdmin ? (
        <>
          <SectionHeading>Admin</SectionHeading>
          <Card style={styles.group}>
            <NavRow icon={ShieldCheck} label="Users, plans, reports & settings" onPress={() => router.push("/admin")} last />
          </Card>
        </>
      ) : null}

      <SectionHeading>Account</SectionHeading>
      <Card style={styles.group}>
        <NavRow label="Delete Booklod Data" onPress={() => setSheet("delete")} danger />
        <NavRow icon={LogOut} label="Sign Out" onPress={() => setSheet("signout")} last />
      </Card>

      <DeleteDataSheet visible={sheet === "delete"} onClose={() => setSheet(null)} onConfirm={handleDelete} />
      <SupportSheet
        visible={sheet === "support"}
        view={supportView}
        onReport={() => setSupportView("report")}
        onClose={() => setSheet(null)}
        supportEmail={settings?.support_email}
      />
      <ConfirmSheet
        visible={sheet === "signout"}
        title="Sign out of Booklod?"
        body="Your books and settings stay saved — you can sign back in anytime."
        confirmLabel="Sign Out"
        loading={signingOut}
        onConfirm={handleSignOut}
        onClose={() => setSheet(null)}
      />
    </ScrollView>
  );
}

function Avatar({ profile, size, loading }: { profile: BooklodProfile; size: number; loading?: boolean }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.green, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
      {loading ? (
        <ActivityIndicator color="white" />
      ) : profile.photoUrl ? (
        <Image source={{ uri: profile.photoUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
      ) : (
        <AppText weight="semibold" size={size * 0.32} color="white">
          {profile.avatarInitial}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", alignItems: "center", gap: 16, padding: 20, marginBottom: 20 },
  cameraBadge: {
    position: "absolute",
    right: -4,
    bottom: -4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.navy,
    borderWidth: 2,
    borderColor: "white",
    alignItems: "center",
    justifyContent: "center",
  },
  group: { overflow: "hidden", marginBottom: 20 },
  divider: { borderBottomWidth: 1, borderBottomColor: C.tan },
  codeBox: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, backgroundColor: C.cream, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  nameEditBlock: { paddingHorizontal: 16 },
  nameEdit: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
});
