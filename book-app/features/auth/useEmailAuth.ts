"use client";

import { useEffect, useRef, useState } from "react";
import { createTemporaryClient } from "../../lib/supabase/client";
import { useAuth } from "./useAuth";
import {
  authErrorCode,
  describeAuthError,
  isCompleteCode,
  looksLikeEmail,
  mayRevealAccount,
  normalizeCode,
  type AuthField,
  type AuthProblem,
} from "./auth-errors";
import { isPasswordTooLong, meetsPasswordRules } from "./password-rules";
import { createPasswordReset } from "./password-reset";

export type AuthStep = "credentials" | "confirm" | "forgot" | "reset";
type CodeKind = "signup" | "reset";

// Supabase's default minimum interval between two emails to the same address.
const RESEND_SECONDS = 60;
const RESET_SENT = "If that email has an account, we've sent a code.";
const PASSWORD_NOT_SAVED =
  "Your email is confirmed, but your password wasn't saved. Use \"Forgot password?\" to set it.";
const SEND_FAILED = "We couldn't send a code. Please try again in a few minutes.";

function emailProblems(address: string): AuthProblem[] {
  if (!address) return [{ field: "email", message: "Enter your email." }];
  if (!looksLikeEmail(address)) return [{ field: "email", message: "Enter a valid email address, like name@example.com." }];
  return [];
}

function newPasswordProblems(password: string): AuthProblem[] {
  if (!password) return [{ field: "password", message: "Choose a password." }];
  if (!meetsPasswordRules(password)) return [{ field: "password", message: "This password doesn't meet every rule below yet." }];
  if (isPasswordTooLong(password)) return [{ field: "password", message: "This password is too long. Use 72 characters or fewer." }];
  return [];
}

function useSecondsLeft(until: number) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  // `now` is stale until the first tick, hence the upper bound.
  return Math.min(RESEND_SECONDS, Math.max(0, Math.ceil((until - now) / 1000)));
}

/** State and actions for the email side of the sign-in screen. Kept the same in the web and mobile apps. */
export function useEmailAuth(clearOtherErrors: () => void) {
  const { signInWithEmail, signUpWithEmail, resendSignUpCode, requestPasswordReset } = useAuth();
  const [step, setStep] = useState<AuthStep>("credentials");
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeAccepted, setCodeAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  // Only when the code was right but Supabase refused the password typed at sign-up.
  const [needsNewPassword, setNeedsNewPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [problems, setProblems] = useState<AuthProblem[]>([]);
  const [message, setMessage] = useState("");
  const [lastSend, setLastSend] = useState<{ kind: CodeKind; email: string; at: number } | null>(null);
  const busyRef = useRef(false);
  const [{ reset, confirm }] = useState(() => {
    const deps = { createTemporaryAuth: () => createTemporaryClient().auth, signIn: signInWithEmail };
    return {
      reset: createPasswordReset({ ...deps, codeType: "recovery" }),
      confirm: createPasswordReset({ ...deps, codeType: "email" }),
    };
  });
  useEffect(
    () => () => {
      reset.discard();
      confirm.discard();
    },
    [reset, confirm],
  );

  const address = email.trim();
  const codeKind: CodeKind = step === "confirm" ? "signup" : "reset";
  const resendAt = (kind: CodeKind) =>
    lastSend?.kind === kind && lastSend.email === address ? lastSend.at + RESEND_SECONDS * 1000 : 0;
  const secondsLeft = useSecondsLeft(resendAt(codeKind));

  const asksNewPassword = step === "reset" || needsNewPassword;
  const choosesPassword = asksNewPassword || (step === "credentials" && isSignUp);

  // A problem shows next to its field, or in the general notice when that field isn't on screen.
  const visible: Record<AuthField, boolean> = {
    email: step === "credentials" || step === "forgot",
    password: step === "credentials" || asksNewPassword,
    code: (step === "confirm" || step === "reset") && !codeAccepted,
  };
  const fieldError = (field: AuthField) =>
    (visible[field] && problems.find((problem) => problem.field === field)?.message) || "";
  const error = problems.find((problem) => !problem.field || !visible[problem.field])?.message ?? "";
  const clearField = (field: AuthField) => setProblems((current) => current.filter((problem) => problem.field !== field));

  function clearNotices() {
    setProblems([]);
    setAlreadyRegistered(false);
    setMessage("");
    clearOtherErrors();
  }

  function goTo(next: AuthStep, notices: { problem?: AuthProblem; message?: string } = {}) {
    reset.discard();
    confirm.discard();
    clearNotices();
    // Confirming a sign-up also sets the password that was just typed.
    if (next !== "confirm") setPassword("");
    setCode("");
    setCodeAccepted(false);
    setNeedsNewPassword(false);
    setShowPassword(false);
    setIsSignUp(false);
    setStep(next);
    setProblems(notices.problem ? [notices.problem] : []);
    setMessage(notices.message ?? "");
  }

  /** Shows what's wrong with the input. Returns whether there was anything. */
  function reject(found: AuthProblem[]) {
    if (!found.length) return false;
    clearNotices();
    setProblems(found);
    return true;
  }

  async function run(fallback: string, action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    clearNotices();
    try {
      await action();
    } catch (e) {
      setProblems([describeAuthError(e, fallback)]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function sendCode(kind: CodeKind) {
    if (kind === "signup") {
      await resendSignUpCode(address);
    } else {
      try {
        await requestPasswordReset(address);
      } catch (e) {
        if (!mayRevealAccount(e)) throw e;
      }
    }
    setLastSend({ kind, email: address, at: Date.now() });
  }

  // Going back and forth within the cooldown reuses the code that was just sent.
  const sentRecently = (kind: CodeKind) => Date.now() < resendAt(kind);

  async function openConfirmStep() {
    try {
      if (!sentRecently("signup")) await sendCode("signup");
      goTo("confirm", { message: "Your email isn't confirmed yet. Enter the code we've sent you to finish." });
    } catch (e) {
      // An earlier code may still work, and this step has the resend button.
      goTo("confirm", { problem: describeAuthError(e, SEND_FAILED) });
    }
  }

  function submitCredentials() {
    // Signing in takes any password: older accounts may have one that predates the rules.
    const passwordProblems: AuthProblem[] = isSignUp
      ? newPasswordProblems(password)
      : password
        ? []
        : [{ field: "password", message: "Enter your password." }];
    if (reject([...emailProblems(address), ...passwordProblems])) return;

    if (isSignUp) {
      void run("We couldn't create your account. Please try again in a few minutes.", async () => {
        const result = await signUpWithEmail(address, password);
        if (result === "already-registered") {
          setAlreadyRegistered(true);
        } else if (result === "needs-code") {
          setLastSend({ kind: "signup", email: address, at: Date.now() });
          goTo("confirm");
        }
      });
      return;
    }
    void run("We couldn't sign you in. Please try again in a few minutes.", async () => {
      try {
        await signInWithEmail(address, password);
      } catch (e) {
        if (authErrorCode(e) !== "email_not_confirmed") throw e;
        await openConfirmStep();
      }
    });
  }

  function submitForgot() {
    if (reject(emailProblems(address))) return;
    void run(SEND_FAILED, async () => {
      if (!sentRecently("reset")) await sendCode("reset");
      goTo("reset", { message: RESET_SENT });
    });
  }

  /** Confirms a sign-up or changes a forgotten password, depending on the step. */
  function submitCode() {
    const isReset = step === "reset";
    const flow = isReset ? reset : confirm;
    const codeProblems: AuthProblem[] =
      codeAccepted || isCompleteCode(code) ? [] : [{ field: "code", message: "Enter the full code from the email." }];
    if (reject([...codeProblems, ...(asksNewPassword ? newPasswordProblems(password) : [])])) return;

    const fallback = isReset
      ? "We couldn't change your password. Please try again in a few minutes."
      : "We couldn't confirm your email. Please try again in a few minutes.";
    void run(fallback, async () => {
      let outcome;
      try {
        outcome = await flow.submit({ email: address, code, password });
      } catch (e) {
        const accepted = flow.isVerified();
        if (accepted || codeAccepted) {
          // The code has been used up, so it can't be reused from the email.
          setCode("");
          setLastSend(null);
        }
        setCodeAccepted(accepted);
        if (accepted && !isReset && authErrorCode(e) === "weak_password") setNeedsNewPassword(true);
        if (!accepted && codeAccepted && !isReset) {
          // The email is confirmed by now, so Supabase won't send another sign-up code.
          goTo("credentials", { message: PASSWORD_NOT_SAVED });
          return;
        }
        throw e;
      }
      setLastSend(null);
      if (outcome === "signed-in") {
        setPassword("");
        setCode("");
      } else if (!isReset) {
        goTo("credentials", { message: "Your email is confirmed. Sign in with your password." });
      } else if (outcome === "sign-in-needed") {
        goTo("credentials", { message: "Your password was changed. Sign in with your new password." });
      } else {
        goTo("credentials", {
          message:
            "Your password was changed, but we couldn't sign out your other devices. Sign in with your new password, then sign out to end those sessions.",
        });
      }
    });
  }

  function resendCode() {
    if (sentRecently(codeKind)) return;
    void run(SEND_FAILED, async () => {
      reset.discard();
      confirm.discard();
      setCodeAccepted(false);
      await sendCode(codeKind);
      setCode("");
      setMessage(codeKind === "signup" ? "If this email still needs confirming, we've sent a new code." : RESET_SENT);
    });
  }

  return {
    step,
    isSignUp,
    email,
    password,
    code,
    codeAccepted,
    asksNewPassword,
    choosesPassword,
    showPassword,
    alreadyRegistered,
    busy,
    error,
    emailError: fieldError("email"),
    passwordError: fieldError("password"),
    codeError: fieldError("code"),
    message,
    secondsLeft,
    /** False while a new password breaks a rule, or the email or code that goes with it is missing. */
    canSubmit:
      !choosesPassword ||
      (meetsPasswordRules(password) && (asksNewPassword ? codeAccepted || isCompleteCode(code) : address !== "")),
    setEmail: (value: string) => {
      setEmail(value);
      clearField("email");
      setAlreadyRegistered(false);
    },
    setPassword: (value: string) => {
      setPassword(value);
      clearField("password");
    },
    setCode: (value: string) => {
      setCode(normalizeCode(value));
      clearField("code");
    },
    toggleShowPassword: () => setShowPassword((current) => !current),
    toggleSignUp: () => {
      clearNotices();
      setShowPassword(false);
      setIsSignUp((current) => !current);
    },
    clearNotices,
    goTo: (next: AuthStep) => {
      if (busyRef.current) return;
      goTo(next, step === "confirm" && codeAccepted && next === "credentials" ? { message: PASSWORD_NOT_SAVED } : {});
    },
    submitCredentials,
    submitForgot,
    submitCode,
    resendCode,
  };
}

export type EmailAuth = ReturnType<typeof useEmailAuth>;
