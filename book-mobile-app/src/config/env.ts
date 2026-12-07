// Expo inlines EXPO_PUBLIC_* variables at build time. See .env.example.
// They must be referenced as literal `process.env.EXPO_PUBLIC_X` for inlining to work.
export const env = {
  apiUrl: (process.env.EXPO_PUBLIC_API_URL || "").replace(/\/+$/, ""),
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || "",
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "",
  // Google OAuth *web* client ID (public). The client secret stays in Supabase.
  googleWebClientId: (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "").trim(),
  // RevenueCat *public* SDK keys (safe to ship in the bundle). Secret keys stay on the server.
  revenueCatIosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY || "",
  revenueCatAndroidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY || "",
  appStoreUrl: process.env.EXPO_PUBLIC_APP_STORE_URL || "",
  playStoreUrl: process.env.EXPO_PUBLIC_PLAY_STORE_URL || "",
  webUrl: (process.env.EXPO_PUBLIC_WEB_URL || process.env.EXPO_PUBLIC_API_URL || "").replace(/\/+$/, ""),
};

export const configurationError =
  !env.apiUrl || !env.supabaseUrl || !env.supabaseAnonKey
    ? "Booklod is not configured. Copy .env.example to .env.local, fill in EXPO_PUBLIC_API_URL, EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY, then restart Expo."
    : "";
