"use client";
import { AuthPage } from "../../features/auth/AuthFeature";
import { SignedOutOnly } from "../../features/app/SignedOutOnly";
import { useAuth } from "../../features/auth/useAuth";

export default function SignInPage() {
  const auth = useAuth();
  const clearAuthError = () => auth.setAuthError("");
  return (
    <SignedOutOnly>
      <div style={{ fontFamily: "'Poppins', sans-serif" }} className="w-full min-h-full">
        <AuthPage
          onSignIn={auth.signInWithProvider}
          signingIn={auth.signingIn}
          authError={auth.authError}
          clearAuthError={clearAuthError}
          configurationError={auth.configurationError}
        />
      </div>
    </SignedOutOnly>
  );
}
