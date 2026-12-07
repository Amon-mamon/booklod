import type { AuthError, Session, User } from "@supabase/supabase-js";
import { authErrorCode } from "./auth-errors";

export type SignUpResult = "signed-in" | "needs-code" | "already-registered";

/**
 * For an email that is already confirmed, Supabase returns a made-up user with no identities
 * (Confirm email on) or an error (off). An unconfirmed one has identities and gets a new code.
 */
export function signUpResult(response: {
  data: { user: Pick<User, "identities"> | null; session: Session | null };
  error: AuthError | null;
}): SignUpResult {
  const { data, error } = response;
  if (["user_already_exists", "email_exists"].includes(authErrorCode(error))) return "already-registered";
  if (error) throw error;
  if (data.session) return "signed-in";
  return data.user?.identities?.length === 0 ? "already-registered" : "needs-code";
}
