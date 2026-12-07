import type { SupabaseClient } from "@supabase/supabase-js";
import { authErrorCode, isSessionGone } from "./auth-errors";

type TemporaryAuth = Pick<SupabaseClient["auth"], "verifyOtp" | "updateUser" | "signOut" | "signInWithPassword">;

interface PasswordResetDeps {
  /**
   * "recovery": forgot password. "email": confirming a sign-up. Sign-up sets the password too,
   * because Supabase keeps the first password given for an unconfirmed email, and that may have
   * been chosen by someone who doesn't own the address.
   */
  codeType: "recovery" | "email";
  /** A client that shares nothing with the main one: verifying the code creates a session at once. */
  createTemporaryAuth: () => TemporaryAuth;
  /** Signs in on the main client. Throws on failure. */
  signIn: (email: string, password: string) => Promise<void>;
}

/** Every outcome means the new password was saved. If it wasn't, `submit` throws. */
export type PasswordResetOutcome = "signed-in" | "sign-in-needed" | "old-sessions-may-remain";

export function createPasswordReset({ codeType, createTemporaryAuth, signIn }: PasswordResetDeps) {
  // The code is single-use, so a verified client is kept for retries with another password.
  let verified: { email: string; auth: TemporaryAuth } | null = null;
  let generation = 0;

  // Best effort: also revokes the temporary session on the server.
  const end = (auth: TemporaryAuth) => void auth.signOut({ scope: "local" }).catch(() => undefined);

  function discard() {
    generation += 1;
    if (verified) end(verified.auth);
    verified = null;
  }

  async function verify(email: string, code: string) {
    const auth = createTemporaryAuth();
    const { error } = await auth.verifyOtp({ email, token: code, type: codeType });
    if (error) throw error;
    return auth;
  }

  // Supabase refuses to set an older, weaker password again, even unchanged. That's fine only if
  // it really is the account's password, so prove it: someone else may have chosen the current one.
  async function assertCurrentPassword(email: string, password: string, weakPassword: Error) {
    const proof = createTemporaryAuth();
    const { error } = await proof.signInWithPassword({ email, password });
    if (error) throw authErrorCode(error) === "invalid_credentials" ? weakPassword : error;
    end(proof);
  }

  async function submit(input: { email: string; code: string; password: string }): Promise<PasswordResetOutcome> {
    const { email, code, password } = input;
    if (verified && verified.email !== email) discard();
    const started = generation;
    const auth = verified?.auth ?? (await verify(email, code));
    verified = null; // in use: a discard() from here on must not end this session mid-request

    try {
      const { error } = await auth.updateUser({ password });
      // Normal when confirming a sign-up: the account already has this password.
      const alreadySet = codeType === "email" && authErrorCode(error) === "same_password";
      if (error && codeType === "email" && authErrorCode(error) === "weak_password") {
        await assertCurrentPassword(email, password, error);
      } else if (error && !alreadySet) {
        throw error;
      }
    } catch (error) {
      if (started === generation && !isSessionGone(error)) verified = { email, auth };
      else end(auth);
      throw error;
    }

    // The password is saved. Nothing below may be reported as a failed reset.
    try {
      const { error } = await auth.signOut({ scope: "global" });
      if (error) throw error;
    } catch {
      end(auth);
      return "old-sessions-may-remain";
    }
    // Cancelled meanwhile (the screen is gone): don't replace whatever session is there now.
    if (started !== generation) return "sign-in-needed";
    try {
      await signIn(email, password);
      return "signed-in";
    } catch {
      return "sign-in-needed";
    }
  }

  return { submit, discard, isVerified: () => verified !== null };
}
