"use client";
import { useId, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Check, Circle, Eye, EyeOff, Loader2 } from "lucide-react";
import { C } from "../../app/components/theme";
import { PASSWORD_HINT, PASSWORD_RULES } from "./password-rules";
import type { EmailAuth } from "./useEmailAuth";

const DANGER = "#B23A3A";

interface FormProps {
  auth: EmailAuth;
  disabled: boolean;
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error: string;
  /** Read by screen readers when the field gets focus. */
  hint?: string;
  /** A button inside the right edge of the field. */
  action?: ReactNode;
}

function Field({ label, error, hint, action, ...input }: FieldProps) {
  const id = useId();
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ");
  return (
    <div className="text-xs" style={{ color: C.navy }}>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <div className="relative mt-1">
        <input
          id={id}
          required
          aria-invalid={!!error}
          aria-describedby={describedBy || undefined}
          className={`min-h-11 w-full rounded-xl border bg-white py-2.5 pl-3 text-sm outline-none focus:ring-2 focus:ring-[#5B8467] ${action ? "pr-12" : "pr-3"}`}
          style={{ borderColor: error ? DANGER : C.tan }}
          {...input}
        />
        {action}
      </div>
      {hint && (
        <span id={`${id}-hint`} hidden>
          {hint}
        </span>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1" style={{ color: DANGER }}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Any password field: show/hide button, and the rules when a new password is being chosen. */
function PasswordField({ label, auth, disabled }: FormProps & { label: string }) {
  const isNew = auth.choosesPassword;
  const Icon = auth.showPassword ? EyeOff : Eye;
  return (
    <>
      <Field
        label={label}
        error={auth.passwordError}
        hint={isNew ? PASSWORD_HINT : undefined}
        type={auth.showPassword ? "text" : "password"}
        placeholder={!isNew ? "Enter your password" : auth.isSignUp ? "Create a password" : "Enter your new password"}
        autoComplete={isNew ? "new-password" : "current-password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={auth.password}
        onChange={(event) => auth.setPassword(event.target.value)}
        disabled={disabled}
        action={
          <button
            type="button"
            onClick={auth.toggleShowPassword}
            disabled={disabled}
            aria-label={auth.showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-xl disabled:opacity-60"
            style={{ color: C.navy }}
          >
            <Icon size={18} aria-hidden />
          </button>
        }
      />
      {isNew && <PasswordChecklist password={auth.password} />}
    </>
  );
}

// No live region: screen reader users can check the list, but it isn't read out on every key.
function PasswordChecklist({ password }: { password: string }) {
  return (
    <div className="text-xs" style={{ color: C.navy }}>
      <p className="font-medium">Password must contain</p>
      <ul className="mt-1 space-y-1">
        {PASSWORD_RULES.map((rule) => {
          const met = rule.test(password);
          return (
            <li key={rule.id} className="flex items-center gap-1.5">
              {met ? (
                <Check size={14} strokeWidth={3} color={C.green} aria-hidden />
              ) : (
                <Circle size={14} color={C.muted} aria-hidden />
              )}
              {rule.label}
              <span className="sr-only">{met ? ": done" : ": not yet"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function AlreadyRegisteredNotice({ auth, disabled }: FormProps) {
  return (
    <div className="mt-4 rounded-xl p-3 text-left text-xs" style={{ background: C.orangeT, color: C.navy }}>
      <p role="alert">
        This email is already registered. Sign in instead, or reset your password if you forgot it. If you joined with
        Google, use Continue with Google.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => auth.goTo("credentials")}
          disabled={disabled}
          className="min-h-11 flex-1 rounded-xl text-sm font-semibold text-white disabled:opacity-60"
          style={{ background: C.green }}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => auth.goTo("forgot")}
          disabled={disabled}
          className="min-h-11 flex-1 rounded-xl border bg-white text-sm font-medium disabled:opacity-60"
          style={{ borderColor: C.tan, color: C.navy }}
        >
          Forgot password?
        </button>
      </div>
    </div>
  );
}

function SubmitButton({ label, busy, disabled }: { label: string; busy: boolean; disabled: boolean }) {
  return (
    <button
      type="submit"
      aria-label={label}
      aria-busy={busy}
      disabled={disabled}
      className="w-full rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60"
      style={{ background: C.green }}
    >
      {busy ? <Loader2 size={16} className="mx-auto animate-spin" /> : label}
    </button>
  );
}

function TextButton({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="block mx-auto min-h-11 px-2 text-xs font-medium disabled:opacity-60"
      style={{ color: C.green }}
    >
      {children}
    </button>
  );
}

const onSubmit = (action: () => void) => (event: FormEvent) => {
  event.preventDefault();
  action();
};

export function CredentialsForm({ auth, disabled }: FormProps) {
  return (
    <>
      <form noValidate className="space-y-3 text-left" onSubmit={onSubmit(auth.submitCredentials)}>
        <Field
          label="Email"
          type="email"
          placeholder="Enter your email"
          autoComplete="email"
          value={auth.email}
          onChange={(event) => auth.setEmail(event.target.value)}
          error={auth.emailError}
          disabled={disabled}
        />
        <PasswordField label="Password" auth={auth} disabled={disabled} />
        <SubmitButton
          label={auth.isSignUp ? "Create account" : "Sign in"}
          busy={auth.busy}
          disabled={disabled || !auth.canSubmit}
        />
      </form>
      <div className="mt-1">
        {!auth.isSignUp && (
          <TextButton onClick={() => auth.goTo("forgot")} disabled={disabled}>
            Forgot password?
          </TextButton>
        )}
        <TextButton onClick={auth.toggleSignUp} disabled={disabled}>
          {auth.isSignUp ? "Already have an account? Sign in" : "New to Booklod? Create an account"}
        </TextButton>
      </div>
    </>
  );
}

export function ForgotForm({ auth, disabled }: FormProps) {
  return (
    <>
      <form noValidate className="mt-8 space-y-3 text-left" onSubmit={onSubmit(auth.submitForgot)}>
        <Field
          label="Email"
          type="email"
          placeholder="Enter your email"
          autoComplete="email"
          autoFocus
          value={auth.email}
          onChange={(event) => auth.setEmail(event.target.value)}
          error={auth.emailError}
          disabled={disabled}
        />
        <SubmitButton label="Send code" busy={auth.busy} disabled={disabled} />
      </form>
      <TextButton onClick={() => auth.goTo("credentials")} disabled={disabled}>
        Back to sign in
      </TextButton>
    </>
  );
}

/** The code step for a new account, and the code + new password step for a reset. */
export function CodeForm({ auth, disabled }: FormProps) {
  const isReset = auth.step === "reset";
  return (
    <>
      <form noValidate className="mt-8 space-y-3 text-left" onSubmit={onSubmit(auth.submitCode)}>
        <p className="text-xs break-words" style={{ color: C.navy }}>
          {auth.codeAccepted ? (
            auth.asksNewPassword ? (
              "Your code was accepted. You only need to choose a password."
            ) : (
              "Your code was accepted. Try again to finish."
            )
          ) : (
            <>
              Use the code sent to <strong>{auth.email.trim()}</strong>.
            </>
          )}
        </p>
        {!auth.codeAccepted && (
          <Field
            label="Code"
            type="text"
            placeholder="Enter the code from your email"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={auth.code}
            onChange={(event) => auth.setCode(event.target.value)}
            error={auth.codeError}
            disabled={disabled}
          />
        )}
        {auth.asksNewPassword && <PasswordField label="New password" auth={auth} disabled={disabled} />}
        <SubmitButton
          label={isReset ? "Change password" : "Confirm email"}
          busy={auth.busy}
          disabled={disabled || !auth.canSubmit}
        />
      </form>
      <div className="mt-1">
        {!auth.codeAccepted && (
          <TextButton onClick={auth.resendCode} disabled={disabled || auth.secondsLeft > 0}>
            {auth.secondsLeft > 0 ? `Resend code in ${auth.secondsLeft}s` : "Resend code"}
          </TextButton>
        )}
        {!auth.codeAccepted && (
          <p className="mt-2 text-xs" style={{ color: C.navy }}>
            No code? Check your spam folder, or ask for a new one.
          </p>
        )}
        <TextButton onClick={() => auth.goTo("credentials")} disabled={disabled}>
          Back to sign in
        </TextButton>
      </div>
    </>
  );
}
