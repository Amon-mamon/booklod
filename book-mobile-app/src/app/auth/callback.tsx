import { useEffect, useState } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { LoadingView } from "@/components/ui/primitives";
import { authErrorCode, isCancelledSignIn, redirectErrorCode } from "@/features/auth/auth-errors";
import { supabase } from "@/lib/supabase";
import { isOAuthInFlight, useAuth } from "@/providers/AuthProvider";

// Deep links land here (booklod://auth/callback?code=...), e.g. from the
// email-confirmation link. OAuth sign-in exchanges its code in AuthProvider.
export default function AuthCallback() {
  const { session } = useAuth();
  const { code, error, error_code } = useLocalSearchParams<{ code?: string; error?: string; error_code?: string }>();
  const [exchangeError, setExchangeError] = useState("");
  const errorCode = exchangeError || redirectErrorCode({ error, error_code });
  const failed = Boolean(errorCode) || (!session && !code);

  useEffect(() => {
    if (session || !code) return;
    if (isOAuthInFlight()) {
      // AuthProvider is already exchanging this code; wait for the session.
      const timer = setTimeout(() => setExchangeError("unknown"), 15_000);
      return () => clearTimeout(timer);
    }
    supabase.auth
      .exchangeCodeForSession(code)
      .then((result) => {
        if (result.error) setExchangeError(authErrorCode(result.error) || "unknown");
      })
      .catch(() => setExchangeError("unknown"));
  }, [code, session]);

  // The index route picks the name step or the library.
  if (session) return <Redirect href="/" />;
  if (failed) {
    // The sign-in screen turns the code into a message. Cancelling stays silent.
    const authError = isCancelledSignIn(errorCode) ? "" : errorCode;
    return <Redirect href={authError ? { pathname: "/sign-in", params: { authError } } : "/sign-in"} />;
  }
  return <LoadingView />;
}
