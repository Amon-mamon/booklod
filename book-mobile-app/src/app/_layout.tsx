import { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold, useFonts } from "@expo-google-fonts/poppins";
import { AppProviders } from "@/providers/AppProviders";
import { useStartupBillingSync } from "@/features/billing/hooks/useBilling";
import { useNamePrompt } from "@/features/profile/hooks/useNamePrompt";
import { useAuth } from "@/providers/AuthProvider";
import { C } from "@/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold });
  if (!fontsLoaded) return null;

  return (
    <AppProviders>
      <StatusBar style="dark" />
      <RootNavigator />
    </AppProviders>
  );
}

function RootNavigator() {
  const { session, ready } = useAuth();
  useStartupBillingSync(ready ? (session?.user.id ?? null) : null);
  const signedIn = Boolean(session);
  // One-time name step after sign-in. The splash stays up until the profile is known;
  // after a sign-in, app/index.tsx waits for it before choosing where to go.
  const { loading: profileLoading, needsName } = useNamePrompt(ready && signedIn);
  const waiting = !ready || profileLoading;

  useEffect(() => {
    if (!waiting) SplashScreen.hideAsync();
  }, [waiting]);

  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.cream } }}>
      <Stack.Protected guard={signedIn && needsName}>
        <Stack.Screen name="choose-name" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !needsName}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="books/new" />
        <Stack.Screen name="books/[id]/index" />
        <Stack.Screen name="books/[id]/edit" />
        <Stack.Screen name="shared-shelf" options={{ presentation: "modal" }} />
        <Stack.Screen name="premium" />
        {/* No back swipe: it would close the recap while swiping to the previous slide. */}
        <Stack.Screen name="recap" options={{ animation: "slide_from_bottom", gestureEnabled: false }} />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="afterword/new" options={{ presentation: "modal" }} />
        <Stack.Screen name="afterword/[id]/index" />
        <Stack.Screen name="afterword/[id]/edit" options={{ presentation: "modal" }} />
        {/* Admin screens: the API enforces admin access on every request. */}
        <Stack.Screen name="admin/index" />
        <Stack.Screen name="admin/users/[id]" />
        <Stack.Screen name="admin/plans/[id]" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Screen name="auth/callback" />
    </Stack>
  );
}
