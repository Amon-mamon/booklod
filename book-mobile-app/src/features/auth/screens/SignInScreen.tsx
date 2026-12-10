import { useEffect, useState } from "react";
import { BackHandler, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { configurationError } from "@/config/env";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { LogoMark } from "@/components/ui/LogoMark";
import { Banner } from "@/components/ui/primitives";
import { useAuth, type OAuthProvider } from "@/providers/AuthProvider";
import { C } from "@/theme";
import { useAppSettings } from "@/features/profile/hooks/useProfile";
import { SIGNUP_DISABLED_MESSAGE, accessRequestMailto, oauthErrorMessage } from "../auth-errors";
import { AlreadyRegisteredNotice, CodeForm, CredentialsForm, ForgotForm } from "../components/EmailAuthForms";
import { useEmailAuth, type AuthStep } from "../hooks/useEmailAuth";

const HEADINGS: Record<AuthStep, { title: string; subtitle: string }> = {
  credentials: { title: "Welcome to Booklod", subtitle: "Your books. Your reading. Your archive." },
  confirm: { title: "Enter the code", subtitle: "Confirm your email to finish signing up." },
  forgot: { title: "Forgot your password?", subtitle: "Enter your email and we'll send you a code." },
  reset: { title: "Choose a new password", subtitle: "Enter the code from your email." },
};

export function SignInScreen() {
  const insets = useSafeAreaInsets();
  const { signInWithOAuth } = useAuth();
  const [signingIn, setSigningIn] = useState<OAuthProvider | null>(null);
  // Set by /auth/callback when a link or a Google/Apple redirect failed.
  const { authError } = useLocalSearchParams<{ authError?: string | string[] }>();
  // A repeated parameter arrives as a new array on every render, which would loop below.
  const redirectError = typeof authError === "string" ? authError : "";
  const [oauthError, setOAuthError] = useState(() => (redirectError ? oauthErrorMessage({ code: redirectError }) : ""));
  const [seenRedirectError, setSeenRedirectError] = useState(redirectError);
  if (redirectError !== seenRedirectError) {
    // This screen was already open when the redirect came in.
    setSeenRedirectError(redirectError);
    if (redirectError) setOAuthError(oauthErrorMessage({ code: redirectError }));
  }
  const auth = useEmailAuth(() => setOAuthError(""));
  const disabled = Boolean(auth.busy || signingIn || configurationError);
  const error = auth.error || oauthError;
  const { data: settings } = useAppSettings();
  const requestAccessUrl = error === SIGNUP_DISABLED_MESSAGE ? accessRequestMailto(settings?.support_email) : null;
  const { title, subtitle } = HEADINGS[auth.step];

  // Android back button: return to the sign-in form instead of leaving the app.
  const { step, goTo } = auth;
  useEffect(() => {
    if (step === "credentials") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      goTo("credentials");
      return true;
    });
    return () => subscription.remove();
  }, [step, goTo]);

  async function signInWith(provider: OAuthProvider) {
    auth.clearNotices();
    setSigningIn(provider);
    try {
      await signInWithOAuth(provider);
    } catch (e) {
      setOAuthError(oauthErrorMessage(e));
    } finally {
      setSigningIn(null);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.cream }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: "center" }}>
          <LogoMark size={44} />
          <AppText weight="bold" size={20} accessibilityRole="header" style={{ marginTop: 12, textAlign: "center" }}>
            {title}
          </AppText>
          <AppText color={C.muted} style={{ marginTop: 6, textAlign: "center" }}>
            {subtitle}
          </AppText>
        </View>

        {auth.step === "credentials" ? (
          <>
            <View style={{ gap: 12, marginTop: 32 }}>
              <Button
                label="Continue with Google"
                variant="outline"
                icon={<GoogleG />}
                loading={signingIn === "google"}
                disabled={disabled}
                onPress={() => signInWith("google")}
              />
              <Button
                label="Continue with Apple"
                variant="navy"
                icon={<AppleLogo />}
                loading={signingIn === "apple"}
                disabled={disabled}
                onPress={() => signInWith("apple")}
              />
            </View>

            <View style={styles.divider}>
              <View style={styles.line} />
              <AppText size={12} color={C.muted}>
                or continue with email
              </AppText>
              <View style={styles.line} />
            </View>
            <CredentialsForm auth={auth} disabled={disabled} />
          </>
        ) : null}
        {auth.step === "forgot" ? <ForgotForm auth={auth} disabled={disabled} /> : null}
        {auth.step === "confirm" || auth.step === "reset" ? <CodeForm key={auth.step} auth={auth} disabled={disabled} /> : null}

        <View style={{ marginTop: 16 }}>
          {configurationError ? <Banner tone="info" message={configurationError} /> : null}
          {error ? <Banner tone="info" message={error} /> : null}
          {requestAccessUrl ? (
            <Button
              label="Request access"
              variant="outline"
              onPress={() => Linking.openURL(requestAccessUrl).catch(() => {})}
              style={{ marginTop: 8 }}
            />
          ) : null}
          {auth.alreadyRegistered ? <AlreadyRegisteredNotice auth={auth} disabled={disabled} /> : null}
          {auth.message ? <Banner tone="success" message={auth.message} /> : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function GoogleG() {
  return (
    <Svg width={16} height={16} viewBox="0 0 18 18">
      <Path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 01-1.8 2.71v2.26h2.9c1.7-1.57 2.7-3.88 2.7-6.61z" />
      <Path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.84.86-3.06.86-2.35 0-4.34-1.59-5.05-3.72H.96v2.33A9 9 0 009 18z" />
      <Path fill="#FBBC05" d="M3.95 10.7A5.4 5.4 0 013.68 9c0-.59.1-1.17.27-1.7V4.97H.96A9 9 0 000 9c0 1.45.35 2.83.96 4.03l2.99-2.33z" />
      <Path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 00.96 4.97l2.99 2.33C4.66 5.17 6.65 3.58 9 3.58z" />
    </Svg>
  );
}

function AppleLogo() {
  return (
    <Svg width={15} height={15} viewBox="0 0 384 512">
      <Path
        fill="#fff"
        d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141 0 184.8 0 273.5c0 26.2 4.8 53.3 14.4 81.2 12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-57.7-90-57.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 24, maxWidth: 420, width: "100%", alignSelf: "center" },
  divider: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 24 },
  line: { flex: 1, height: 1, backgroundColor: C.tan },
});
