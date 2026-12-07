import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import * as Linking from "expo-linking";

const PATH = "auth/callback";

/**
 * Where Supabase sends the user back after Google/Apple sign-in or an email link.
 * Every address used must be in Supabase > Authentication > URL Configuration > Redirect URLs.
 *
 * Development and store builds: booklod://auth/callback.
 * Expo Go can't open booklod://, but on Android it can report its environment as
 * "bare", which makes Linking.createURL pick booklod:// anyway. So build its address here.
 */
export function getAuthRedirectUrl(): string {
  const host = Constants.expoConfig?.hostUri;
  if (!isRunningInExpoGo() || !host) return Linking.createURL(PATH);
  // Tunnels are HTTPS (exps) and have no port; LAN addresses are HTTP (exp) with one.
  const scheme = /:\d+$/.test(host) ? "exp" : "exps";
  return `${scheme}://${host}/--/${PATH}`;
}
