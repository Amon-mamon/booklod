import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { env } from "@/config/env";
import { secureStorage } from "@/lib/secure-storage";

// The mobile app signs in with Supabase Auth directly (same project as the
// web app) and sends the access token to the Booklod API as a Bearer token.
const supabaseUrl = env.supabaseUrl || "https://not-configured.supabase.co";
const supabaseAnonKey = env.supabaseAnonKey || "missing";

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    // Native: encrypted Keychain/Keystore. Web: supabase-js default (localStorage).
    storage: Platform.OS === "web" ? undefined : secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: "pkce",
  },
});

/** A separate in-memory client for the password reset. It never touches the app's session. */
export function createTemporaryClient() {
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "booklod-password-reset",
    },
  });
}

// Only refresh tokens while the app is in the foreground.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
