"use client";
import { useApp } from "../../../../features/app/AppShell";
import { RecapPage } from "../../../../features/recap/pages/RecapPage";

export default function RecapRoute() {
  return <RecapPage showToast={useApp().showToast} />;
}
