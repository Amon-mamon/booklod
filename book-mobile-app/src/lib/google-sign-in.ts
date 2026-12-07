// Android's own Google account picker. Some browsers never return to booklod://,
// which leaves the browser sign-in loading forever; this doesn't need a browser.
import { Platform, TurboModuleRegistry } from "react-native";
import { env } from "@/config/env";

export type GoogleIdTokenResult =
  | { type: "success"; idToken: string }
  | { type: "cancelled" }
  /** Not set up, not in this build (Expo Go, older builds) or no Play services. Use the browser. */
  | { type: "unavailable" };

// Google's DEVELOPER_ERROR: package name, SHA-1 or web client ID don't match Google Cloud.
const DEVELOPER_ERROR = "10";
const NETWORK_ERROR = "7";

let configured = false;

/** Shows the account picker and returns a Google ID token for Supabase to verify. */
export async function getGoogleIdToken(): Promise<GoogleIdTokenResult> {
  if (Platform.OS !== "android") return { type: "unavailable" };
  if (!env.googleWebClientId) {
    if (__DEV__) console.warn("[google] EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is not set, so the browser is used.");
    return { type: "unavailable" };
  }
  // Importing the package throws when its native code isn't in the build, so check first.
  if (!TurboModuleRegistry.get("RNGoogleSignin")) return { type: "unavailable" };
  const { GoogleSignin, isErrorWithCode, statusCodes } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@react-native-google-signin/google-signin") as typeof import("@react-native-google-signin/google-signin");

  if (!configured) {
    // The ID token is issued for the web client, which is the one Supabase accepts.
    GoogleSignin.configure({ webClientId: env.googleWebClientId });
    configured = true;
  }

  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: false });
  } catch {
    return { type: "unavailable" };
  }

  try {
    // Forget the last account, so people can always choose a different one.
    await GoogleSignin.signOut().catch(() => undefined);
    const response = await GoogleSignin.signIn();
    // Supabase keeps the session, so don't leave Google's copy of the account and token on the phone.
    await GoogleSignin.signOut().catch(() => undefined);
    if (response.type === "cancelled") return { type: "cancelled" };
    if (!response.data.idToken) throw new Error("Google did not return an ID token.");
    return { type: "success", idToken: response.data.idToken };
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return { type: "unavailable" };
      if (error.code === DEVELOPER_ERROR) {
        // Released apps still get the browser. In development, fail so the mistake is noticed.
        if (!__DEV__) return { type: "unavailable" };
        console.warn("[google] Check the package name, SHA-1 and web client ID in Google Cloud (DEVELOPER_ERROR).");
      }
      // Same shape as Supabase's "no response" error, so the user gets the connection message.
      if (error.code === NETWORK_ERROR) {
        throw Object.assign(new Error("No connection to Google."), { name: "AuthRetryableFetchError", status: 0 });
      }
    }
    throw error;
  }
}
