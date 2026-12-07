import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type TextInputProps } from "react-native";
import { Check, Circle, Eye, EyeOff } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { C, radius } from "@/theme";
import type { EmailAuth } from "../hooks/useEmailAuth";
import { PASSWORD_HINT, PASSWORD_RULES } from "../password-rules";

interface FormProps {
  auth: EmailAuth;
  disabled: boolean;
}

function FieldFrame({ label, error, children }: { label: string; error: string; children: ReactNode }) {
  return (
    <View>
      <AppText weight="medium" size={12} style={{ marginBottom: 4 }}>
        {label}
      </AppText>
      {children}
      {error ? (
        <AppText size={12} color={C.danger} accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ marginTop: 4 }}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

function Field({ label, error, ...input }: { label: string; error: string } & TextInputProps) {
  return (
    <FieldFrame label={label} error={error}>
      <TextField accessibilityLabel={label} invalid={Boolean(error)} {...input} />
    </FieldFrame>
  );
}

/** Any password field: show/hide button, and the rules when a new password is being chosen. */
function PasswordField({ label, auth, disabled, onSubmit }: FormProps & { label: string; onSubmit: () => void }) {
  const isNew = auth.choosesPassword;
  const Icon = auth.showPassword ? EyeOff : Eye;
  return (
    <View style={{ gap: 12 }}>
      <FieldFrame label={label} error={auth.passwordError}>
        <View>
          <TextField
            value={auth.password}
            onChangeText={auth.setPassword}
            placeholder={!isNew ? "Enter your password" : auth.isSignUp ? "Create a password" : "Enter your new password"}
            secureTextEntry={!auth.showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={isNew ? "new-password" : "current-password"}
            textContentType={isNew ? "newPassword" : "password"}
            editable={!disabled}
            onSubmitEditing={onSubmit}
            returnKeyType="go"
            accessibilityLabel={label}
            accessibilityHint={isNew ? PASSWORD_HINT : undefined}
            invalid={Boolean(auth.passwordError)}
            style={{ minHeight: 44, paddingRight: 48 }}
          />
          <Pressable
            onPress={auth.toggleShowPassword}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={auth.showPassword ? "Hide password" : "Show password"}
            style={styles.eye}
          >
            <Icon size={18} color={C.navy} />
          </Pressable>
        </View>
      </FieldFrame>
      {isNew ? <PasswordChecklist password={auth.password} /> : null}
    </View>
  );
}

// No live region: screen reader users can check the list, but it isn't read out on every key.
function PasswordChecklist({ password }: { password: string }) {
  return (
    <View style={{ gap: 4 }}>
      <AppText weight="medium" size={12}>
        Password must contain
      </AppText>
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <View key={rule.id} accessible accessibilityLabel={`${rule.label}: ${met ? "done" : "not yet"}`} style={styles.rule}>
            {met ? <Check size={14} color={C.green} strokeWidth={3} /> : <Circle size={14} color={C.muted} />}
            <AppText size={12} style={{ flex: 1 }}>
              {rule.label}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

export function AlreadyRegisteredNotice({ auth, disabled }: FormProps) {
  return (
    <View style={styles.notice}>
      <AppText size={12} accessibilityRole="alert" accessibilityLiveRegion="polite">
        This email is already registered. Sign in instead, or reset your password if you forgot it. If you joined with Google, use
        Continue with Google.
      </AppText>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button
          label="Sign in"
          variant="green"
          disabled={disabled}
          onPress={() => auth.goTo("credentials")}
          style={{ flex: 1, minHeight: 44 }}
        />
        <Button
          label="Forgot password?"
          variant="outline"
          disabled={disabled}
          onPress={() => auth.goTo("forgot")}
          style={{ flex: 1, minHeight: 44 }}
        />
      </View>
    </View>
  );
}

function EmailField({ auth, disabled, ...input }: FormProps & TextInputProps) {
  return (
    <Field
      label="Email"
      value={auth.email}
      onChangeText={auth.setEmail}
      placeholder="Enter your email"
      keyboardType="email-address"
      autoCapitalize="none"
      autoComplete="email"
      textContentType="emailAddress"
      editable={!disabled}
      error={auth.emailError}
      {...input}
    />
  );
}

function TextButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={{ minHeight: 44, paddingHorizontal: 8, alignSelf: "center", justifyContent: "center", opacity: disabled ? 0.6 : 1 }}
    >
      <AppText weight="medium" size={12} color={C.green}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function CredentialsForm({ auth, disabled }: FormProps) {
  return (
    <>
      <View style={{ gap: 12 }}>
        <EmailField auth={auth} disabled={disabled} />
        <PasswordField label="Password" auth={auth} disabled={disabled} onSubmit={auth.submitCredentials} />
        <Button
          label={auth.isSignUp ? "Create account" : "Sign in"}
          variant="green"
          loading={auth.busy}
          disabled={disabled || !auth.canSubmit}
          onPress={auth.submitCredentials}
        />
      </View>
      <View style={{ marginTop: 4 }}>
        {auth.isSignUp ? null : <TextButton label="Forgot password?" onPress={() => auth.goTo("forgot")} disabled={disabled} />}
        <TextButton
          label={auth.isSignUp ? "Already have an account? Sign in" : "New to Booklod? Create an account"}
          onPress={auth.toggleSignUp}
          disabled={disabled}
        />
      </View>
    </>
  );
}

export function ForgotForm({ auth, disabled }: FormProps) {
  return (
    <View style={{ marginTop: 32 }}>
      <View style={{ gap: 12 }}>
        <EmailField auth={auth} disabled={disabled} autoFocus onSubmitEditing={auth.submitForgot} returnKeyType="send" />
        <Button label="Send code" variant="green" loading={auth.busy} disabled={disabled} onPress={auth.submitForgot} />
      </View>
      <TextButton label="Back to sign in" onPress={() => auth.goTo("credentials")} disabled={disabled} />
    </View>
  );
}

/** The code step for a new account, and the code + new password step for a reset. */
export function CodeForm({ auth, disabled }: FormProps) {
  const isReset = auth.step === "reset";
  return (
    <View style={{ marginTop: 32 }}>
      <View style={{ gap: 12 }}>
        {auth.codeAccepted ? (
          <AppText size={12}>
            {auth.asksNewPassword
              ? "Your code was accepted. You only need to choose a password."
              : "Your code was accepted. Try again to finish."}
          </AppText>
        ) : (
          <>
            <AppText size={12}>
              Use the code sent to{" "}
              <AppText weight="bold" size={12}>
                {auth.email.trim()}
              </AppText>
              .
            </AppText>
            <Field
              label="Code"
              value={auth.code}
              onChangeText={auth.setCode}
              error={auth.codeError}
              placeholder="Enter the code from your email"
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              autoFocus
              editable={!disabled}
            />
          </>
        )}
        {auth.asksNewPassword ? (
          <PasswordField label="New password" auth={auth} disabled={disabled} onSubmit={auth.submitCode} />
        ) : null}
        <Button
          label={isReset ? "Change password" : "Confirm email"}
          variant="green"
          loading={auth.busy}
          disabled={disabled || !auth.canSubmit}
          onPress={auth.submitCode}
        />
      </View>
      <View style={{ marginTop: 4 }}>
        {auth.codeAccepted ? null : (
          <TextButton
            label={auth.secondsLeft > 0 ? `Resend code in ${auth.secondsLeft}s` : "Resend code"}
            onPress={auth.resendCode}
            disabled={disabled || auth.secondsLeft > 0}
          />
        )}
        {auth.codeAccepted ? null : (
          <AppText size={12} style={{ marginTop: 8, textAlign: "center" }}>
            No code? Check your spam folder, or ask for a new one.
          </AppText>
        )}
        <TextButton label="Back to sign in" onPress={() => auth.goTo("credentials")} disabled={disabled} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  eye: { position: "absolute", right: 0, top: 0, bottom: 0, width: 44, alignItems: "center", justifyContent: "center" },
  rule: { flexDirection: "row", alignItems: "center", gap: 6 },
  notice: { backgroundColor: C.orangeT, borderRadius: radius.md, padding: 12, gap: 12 },
});
