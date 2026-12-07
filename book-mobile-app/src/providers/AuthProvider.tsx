import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { configurationError } from "@/config/env";
import { isCancelledSignIn, redirectErrorCode } from "@/features/auth/auth-errors";
import { signUpResult, type SignUpResult } from "@/features/auth/sign-up-result";
import { getAuthRedirectUrl } from "@/lib/auth-redirect";
import { getGoogleIdToken } from "@/lib/google-sign-in";
import { setPurchasesUser } from "@/lib/purchases";
import { supabase } from "@/lib/supabase";

WebBrowser.maybeCompleteAuthSession();

export type OAuthProvider = "google" | "apple";

interface AuthContextValue {
  session: Session | null;
  ready: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<SignUpResult>;
  resendSignUpCode: (email: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  signInWithOAuth: (provider: OAuthProvider) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const authRedirectUrl = getAuthRedirectUrl();

// While signInWithOAuth is exchanging its code, the deep link can also reach
// the /auth/callback route (Android). The route must not exchange the same
// PKCE code a second time.
let oauthInFlight = false;
export const isOAuthInFlight = () => oauthInFlight;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(Boolean(configurationError));
  const queryClient = useQueryClient();
  const userIdRef = useRef<string | null | undefined>(undefined);

  // Cached data belongs to one user. Drop it whenever the user changes or the
  // session ends for any reason (sign-out, expiry, revoked elsewhere).
  useEffect(() => {
    const userId = session?.user.id ?? null;
    if (userIdRef.current !== undefined && userIdRef.current !== userId) queryClient.clear();
    userIdRef.current = userId;
  }, [session, queryClient]);

  // RevenueCat app user id = Supabase user id, so purchases follow the account
  // across devices. No-op when purchases aren't available in this build.
  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (ready) void setPurchasesUser(userId);
  }, [ready, userId]);

  useEffect(() => {
    if (configurationError) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => active && setSession(data.session))
      .finally(() => active && setReady(true));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    const response = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: authRedirectUrl },
    });
    return signUpResult(response);
  }, []);

  const resendSignUpCode = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: authRedirectUrl },
    });
    if (error) throw error;
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) throw error;
  }, []);

  const signInWithOAuth = useCallback(async (provider: OAuthProvider) => {
    if (provider === "google") {
      const google = await getGoogleIdToken();
      if (google.type === "cancelled") return;
      if (google.type === "success") {
        const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: google.idToken });
        if (error) throw error;
        return;
      }
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: authRedirectUrl, skipBrowserRedirect: true },
    });
    if (error) throw error;
    if (!data.url) throw new Error("Couldn't start sign-in. Please try again.");

    oauthInFlight = true;
    try {
      const result = await WebBrowser.openAuthSessionAsync(data.url, authRedirectUrl);
      if (result.type !== "success") return; // user cancelled

      const { queryParams } = Linking.parse(result.url);
      const errorCode = redirectErrorCode(queryParams ?? {});
      if (isCancelledSignIn(errorCode)) return; // said no on the Google or Apple page
      if (errorCode) throw Object.assign(new Error("Sign-in failed."), { code: errorCode });
      const code = queryParams?.code;
      if (typeof code !== "string") throw new Error("Sign-in did not return an authorization code.");
      const exchange = await supabase.auth.exchangeCodeForSession(code);
      if (exchange.error) throw exchange.error;
    } finally {
      oauthInFlight = false;
    }
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  const value = useMemo(
    () => ({
      session,
      ready,
      signInWithEmail,
      signUpWithEmail,
      resendSignUpCode,
      requestPasswordReset,
      signInWithOAuth,
      signOut,
    }),
    [
      session,
      ready,
      signInWithEmail,
      signUpWithEmail,
      resendSignUpCode,
      requestPasswordReset,
      signInWithOAuth,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>.");
  return ctx;
}
