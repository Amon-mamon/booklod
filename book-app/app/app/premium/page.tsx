"use client";
import { useApp } from "../../../features/app/AppShell";
import { PremiumPage } from "../../../features/profile/pages/PremiumPage";

export default function PremiumRoute() {
  const { profile } = useApp();
  return <PremiumPage profile={profile} />;
}
