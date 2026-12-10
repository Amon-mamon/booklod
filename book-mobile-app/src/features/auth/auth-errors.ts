// Error codes come from @supabase/auth-js (lib/error-codes). Same copy in both apps.
const RATE_LIMIT_CODES = ["over_email_send_rate_limit", "over_request_rate_limit"];
const SESSION_GONE_CODES = [
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "bad_jwt",
  "no_authorization",
  "user_not_found",
];
// Rejected before Supabase looks the account up, so they say nothing about it.
const INPUT_CODES = ["validation_failed", "email_address_invalid", "captcha_failed"];

/**
 * Shown when Supabase sign-ups are off (invite-only testing). The sign-in
 * screens add a "Request access" button under this exact message.
 */
export const SIGNUP_DISABLED_MESSAGE =
  "Booklod is invite-only while we test. New here? Request access and we'll add you. Already have an account? Sign in instead.";

interface AuthErrorLike {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
  reasons?: string[];
}

export type AuthField = "email" | "password" | "code";
/** A message for the user, and the field it belongs to if there is one. */
export interface AuthProblem {
  field?: AuthField;
  message: string;
}

const asAuthError = (error: unknown): AuthErrorLike =>
  typeof error === "object" && error !== null ? (error as AuthErrorLike) : {};

export const authErrorCode = (error: unknown) => asAuthError(error).code ?? "";

const isRateLimit = (error: unknown) =>
  RATE_LIMIT_CODES.includes(authErrorCode(error)) || asAuthError(error).status === 429;

// auth-js uses this name both for "no response" (status 0) and for 5xx answers, such as a failed email send.
const isRetryable = (error: unknown) => asAuthError(error).name === "AuthRetryableFetchError";

/** The session behind a verified reset code no longer works, so a new code is needed. */
export const isSessionGone = (error: unknown) =>
  asAuthError(error).name === "AuthSessionMissingError" || SESSION_GONE_CODES.includes(authErrorCode(error));

/**
 * Supabase only tries to send a reset email to accounts that exist, so a server error
 * here would give away that the email is registered. Status 0 means no response at all.
 * Rate limits are still shown: people need to know to wait.
 */
export const mayRevealAccount = (error: unknown) =>
  typeof asAuthError(error).status === "number" &&
  !isRateLimit(error) &&
  asAuthError(error).status !== 0 &&
  !INPUT_CODES.includes(authErrorCode(error));

function weakPasswordMessage(reasons: string[] = []) {
  if (reasons.includes("pwned")) {
    return "This password has appeared in a data leak, so it isn't safe to use. Choose a different one.";
  }
  if (reasons.includes("length")) return "This password is too short. Choose a longer one.";
  if (reasons.includes("characters")) {
    return "This password needs a capital letter, a small letter, a number and a special character.";
  }
  return "This password is too easy to guess. Choose a stronger one.";
}

/** Our own copy for every error. Supabase's text is never shown: it's technical and can change. */
export function describeAuthError(error: unknown, fallback: string): AuthProblem {
  const { status = 0, message = "", reasons } = asAuthError(error);
  if (isRateLimit(error)) {
    // Also used for the wait between two emails to one address: "... after 24 seconds."
    const wait = /after (\d+) seconds?/.exec(message)?.[1];
    if (wait && authErrorCode(error) === "over_email_send_rate_limit") {
      return { message: `We just sent an email to this address. Wait ${wait} seconds, then try again.` };
    }
    return authErrorCode(error) === "over_email_send_rate_limit"
      ? { message: "Too many emails requested. Please wait a while, then try again." }
      : { message: "Too many attempts. Please wait a few minutes, then try again." };
  }
  if (isSessionGone(error)) return { field: "code", message: "Your code is no longer valid. Ask for a new one and try again." };

  switch (authErrorCode(error)) {
    case "invalid_credentials":
      return {
        message:
          "Wrong email or password. Check both and try again, or use \"Forgot password?\". If you joined with Google, use Continue with Google.",
      };
    case "otp_expired":
      return { field: "code", message: "That code is wrong or has expired. Check it and try again, or ask for a new one." };
    case "weak_password":
      return { field: "password", message: weakPasswordMessage(reasons) };
    case "same_password":
      return {
        field: "password",
        message: "That's already your password. Choose a different one, or go back and sign in with it.",
      };
    case "email_address_invalid":
      return { field: "email", message: "This email address can't be used. Check it for typos, or use a different one." };
    case "email_address_not_authorized":
      return { field: "email", message: "We can't send emails to this address. Use a different one, or continue with Google." };
    case "validation_failed":
      return /email/i.test(message)
        ? { field: "email", message: "Enter a valid email address, like name@example.com." }
        : { message: "Some of the details weren't accepted. Check them and try again." };
    case "email_not_confirmed":
      return { message: "Your email isn't confirmed yet. Sign in with your email and password and we'll send you a code." };
    case "provider_email_needs_verification":
      return { message: "Your email needs confirming first. Check your inbox, then try again." };
    case "signup_disabled":
      return { message: SIGNUP_DISABLED_MESSAGE };
    case "email_provider_disabled":
    case "otp_disabled":
      return { message: "Signing in with email is turned off right now. Continue with Google or Apple instead." };
    case "provider_disabled":
    case "oauth_provider_not_supported":
      return { message: "That way of signing in is turned off right now. Please use another one." };
    case "user_banned":
      return { message: "This account has been suspended, so you can't sign in. Contact Booklod if you think this is a mistake." };
    case "captcha_failed":
      return { message: "The security check didn't go through. Refresh or reopen Booklod, then try again." };
  }
  if (status >= 500) return { message: "Something went wrong on our side. Please try again in a few minutes." };
  if (isRetryable(error)) return { message: "We couldn't reach the server. Check your connection and try again." };
  return { message: fallback };
}

const CANCELLED_CODES = ["access_denied", "user_cancelled_authorize"];
const EXPIRED_SIGN_IN_CODES = [
  "bad_oauth_state",
  "bad_oauth_callback",
  "flow_state_not_found",
  "flow_state_expired",
  "bad_code_verifier",
  "pkce_code_verifier_not_found",
];

/** The error code in a redirect back from Google, Apple or an email link. "" if there is none. */
export const redirectErrorCode = (params: { error?: unknown; error_code?: unknown }) =>
  [params.error_code, params.error].find((value): value is string => typeof value === "string" && value !== "") ?? "";

/** `access_denied` without a more specific `error_code` means the user said no at Google or Apple. */
export const isCancelledSignIn = (code: string) => CANCELLED_CODES.includes(code);

/** For Google and Apple sign-in, and for links that lead back to the app. */
export function oauthErrorMessage(error: unknown): string {
  const code = authErrorCode(error);
  if (isCancelledSignIn(code)) return "Sign-in was cancelled. Try again, or use another way to sign in.";
  if (code === "otp_expired") return "That link has expired or was already used. Sign in, and we'll send you a new code if you need one.";
  if (EXPIRED_SIGN_IN_CODES.includes(code) || isSessionGone(error)) return "That sign-in took too long or was interrupted. Please try again.";
  return describeAuthError(error, "We couldn't sign you in that way. Please try again, or use another way to sign in.").message;
}

export const looksLikeEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/** Digits only, so "123 456" pastes cleanly. The length is a Supabase setting (6 to 10). */
export const normalizeCode = (value: string) => value.replace(/\D/g, "").slice(0, 10);
export const isCompleteCode = (code: string) => /^\d{6,10}$/.test(code);

/**
 * A mailto: link that asks the support address (Admin → Settings) for access.
 * The address is encoded so it can't add recipients. Null if none is set.
 */
export function accessRequestMailto(supportEmail: string | undefined): string | null {
  if (!supportEmail || !looksLikeEmail(supportEmail)) return null;
  const to = supportEmail.split("@").map(encodeURIComponent).join("@");
  const subject = encodeURIComponent("Booklod access request");
  const body = encodeURIComponent("Hi! Please add me to the Booklod test. The email I sign in with is: ");
  return `mailto:${to}?subject=${subject}&body=${body}`;
}
