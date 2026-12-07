"use client";

import { createContext, createElement, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "../../lib/supabase/client";
import type { OAuthProvider } from "../shared/types";
import { describeAuthError, oauthErrorMessage } from "./auth-errors";
import { clearRedirectError, readRedirectError } from "./redirect-error";
import { signUpResult } from "./sign-up-result";

function useAuthState() {
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(configured);
  const [authReady, setAuthReady] = useState(!configured);
  const [signingIn, setSigningIn] = useState<OAuthProvider | null>(null);
  const [authError, setAuthError] = useState("");
  const configurationError = configured
    ? ""
    : "Supabase is not configured. Copy .env.example to .env.local, add your project URL and anon key, then restart the dev server.";

  useEffect(() => {
    let active = true;

    if (!configured) {
      return () => {
        active = false;
      };
    }

    // Google and Apple send people back to the home page, also when sign-in failed.
    // supabase-js reads the URL while it starts, so it's only cleaned up after getSession.
    const redirectError = readRedirectError(window.location.href);
    const supabase = getSupabaseClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      // The initial event can arrive after a redirect error was set.
      if (event !== "INITIAL_SESSION") setAuthError("");
      // Supabase re-emits SIGNED_IN / TOKEN_REFRESHED when the tab regains focus.
      // Keep the same user object when nothing about the user changed, so the
      // app doesn't reload all data, and never flip back into a loading state
      // here (nothing would ever turn it off again).
      const next = session?.user || null;
      setUser((prev) =>
        prev && next && prev.id === next.id && prev.updated_at === next.updated_at ? prev : next,
      );
    });

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        // Before router.replace below, which a later history change would cancel.
        if (active && redirectError) clearRedirectError();
        if (error) throw error;
        if (active) {
          setUser(data.session?.user || null);
          setLoading(Boolean(data.session?.user));
          if (redirectError && !data.session) {
            setAuthError(oauthErrorMessage({ code: redirectError }));
            router.replace("/signin");
          }
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setAuthError(
            describeAuthError(error, "We couldn't check whether you're signed in. Refresh the page, or sign in again.").message,
          );
        }
      })
      .finally(() => {
        if (active) {
          setAuthReady(true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [configured, router]);

  // Pressing Back on the Google or Apple page can restore this page as it was, buttons still disabled.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setSigningIn(null);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  const signInWithProvider = useCallback(async (provider: OAuthProvider) => {
    setSigningIn(provider);
    setAuthError("");
    try {
      const { error } = await getSupabaseClient().auth.signInWithOAuth({
        provider: provider === "Google" ? "google" : "apple",
        options: { redirectTo: window.location.origin },
      });
      if (error) throw error;
    } catch (error: unknown) {
      setAuthError(oauthErrorMessage(error));
      setSigningIn(null);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const { error } = await getSupabaseClient().auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    const response = await getSupabaseClient().auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    return signUpResult(response);
  }, []);

  const resendSignUpCode = useCallback(async (email: string) => {
    const { error } = await getSupabaseClient().auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email);
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) throw error;
  }, []);

  return {
    user,
    loading,
    authReady,
    signingIn,
    authError,
    configurationError,
    setAuthError,
    signInWithProvider,
    signInWithEmail,
    signUpWithEmail,
    resendSignUpCode,
    requestPasswordReset,
    signOut,
  };
}

type AuthState = ReturnType<typeof useAuthState>;
const AuthContext = createContext<AuthState | null>(null);

// One auth subscription for the whole site, so moving between pages never re-checks the session.
export function AuthProvider({ children }: { children: ReactNode }) {
  return createElement(AuthContext.Provider, { value: useAuthState() }, children);
}

export function useAuth(): AuthState {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside <AuthProvider>.");
  return auth;
}
