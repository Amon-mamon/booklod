import { Redirect } from "expo-router";
import { LoadingView } from "@/components/ui/primitives";
import { useNamePrompt } from "@/features/profile/hooks/useNamePrompt";
import { useAuth } from "@/providers/AuthProvider";

export default function Index() {
  const { session } = useAuth();
  // Wait for the profile so a new user goes straight to the name step.
  const { loading, needsName } = useNamePrompt(Boolean(session));
  if (!session) return <Redirect href="/sign-in" />;
  if (loading) return <LoadingView />;
  return <Redirect href={needsName ? "/choose-name" : "/library"} />;
}
