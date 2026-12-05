"use client";
import { useApp } from "../../../features/app/AppShell";
import { ProfilePage } from "../../../features/profile/pages/ProfilePage";

export default function ProfileRoute() {
  const app = useApp();
  return (
    <ProfilePage
      isAdmin={app.isAdmin}
      supportEmail={app.settings?.support_email || ""}
      profile={app.profile}
      bookCount={app.books.length}
      onSignOut={app.signOut}
      onUpdateProfile={app.updateProfile}
      onProfileChanged={app.setServerProfile}
      onDeleteAccount={app.deleteAccount}
      showToast={app.showToast}
    />
  );
}
