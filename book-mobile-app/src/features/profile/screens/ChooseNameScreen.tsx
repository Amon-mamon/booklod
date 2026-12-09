// Shown once after sign-in while profile.namePromptDone is false (guarded in app/_layout.tsx).
// Same screen on the web: book-app/features/profile/components/ChooseNameStep.tsx.
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { errorMessage } from "@/api/client";
import { Screen } from "@/components/layout/Screen";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { LogoMark } from "@/components/ui/LogoMark";
import { Banner, FieldLabel } from "@/components/ui/primitives";
import { TextField } from "@/components/ui/TextField";
import { C } from "@/theme";
import { useDismissNamePrompt } from "../hooks/useNamePrompt";
import { useProfile, useUpdateProfile } from "../hooks/useProfile";
import { NAME_MAX, nameHint, nameProblem } from "../name-rules";

export function ChooseNameScreen() {
  const { data: profile } = useProfile();
  const updateProfile = useUpdateProfile();
  const dismiss = useDismissNamePrompt();
  const [name, setName] = useState(profile?.name ?? "");
  const [busy, setBusy] = useState<"continue" | "skip" | null>(null);
  const [error, setError] = useState("");
  const [skipFailed, setSkipFailed] = useState(false);
  const problem = nameProblem(name);

  // On success the profile in the cache has namePromptDone: true and the root
  // guard moves on to the app. Dismissing too means it can't loop.
  async function submit() {
    if (problem || busy) return;
    setBusy("continue");
    setError("");
    try {
      await updateProfile.mutateAsync({ name: name.trim() });
      dismiss();
    } catch (e) {
      setError(errorMessage(e, "We couldn't save your name. Please try again."));
      setBusy(null);
    }
  }

  async function skip() {
    if (busy) return;
    setBusy("skip");
    setError("");
    try {
      await updateProfile.mutateAsync({ namePromptDone: true });
      dismiss();
    } catch (e) {
      setError(errorMessage(e, "We couldn't save that. Please try again."));
      setSkipFailed(true);
      setBusy(null);
    }
  }

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <LogoMark size={40} />
          <AppText weight="semibold" size={24} style={styles.title} accessibilityRole="header">
            What name should other readers see?
          </AppText>
          <AppText color={C.muted}>
            It&apos;s shown on your Afterword posts and comments. You can change it anytime in Profile.
          </AppText>

          <View style={styles.field}>
            <FieldLabel>Name</FieldLabel>
            <TextField
              autoFocus
              value={name}
              onChangeText={setName}
              invalid={Boolean(problem)}
              maxLength={NAME_MAX * 2 + 20}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="nickname"
              returnKeyType="done"
              onSubmitEditing={submit}
              accessibilityLabel="Name"
              accessibilityHint={`${NAME_MAX} characters at most, no @`}
            />
            <AppText size={12} color={problem ? C.danger : C.muted} style={{ marginTop: 4 }} accessibilityLiveRegion="polite">
              {problem ? `${problem} ` : ""}
              {nameHint(name)}
            </AppText>
          </View>

          {error ? <Banner message={error} /> : null}

          <Button label="Continue" pill onPress={submit} loading={busy === "continue"} disabled={Boolean(problem) || busy !== null} style={styles.primary} />
          <Button label="Skip for now" variant="outline" pill onPress={skip} loading={busy === "skip"} disabled={busy !== null} />
          {skipFailed && busy === null ? (
            <Pressable onPress={dismiss} accessibilityRole="button" style={styles.escape}>
              <AppText weight="medium" style={{ textDecorationLine: "underline" }}>
                Go to Booklod without saving
              </AppText>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 32, paddingBottom: 32 },
  title: { marginTop: 24, marginBottom: 8, lineHeight: 32 },
  field: { marginTop: 24, marginBottom: 16 },
  primary: { marginTop: 8, marginBottom: 8 },
  escape: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
});
