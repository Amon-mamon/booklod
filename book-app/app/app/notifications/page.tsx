"use client";
import { Bell, Megaphone } from "lucide-react";
import { C } from "../../components/theme";
import { useApp } from "../../../features/app/AppShell";
import { EmptyState } from "../../../features/library/components/ReadingDigest";

// shortcut: only shows the admin announcement; add a notifications API when reminders/updates are sent per user.
export default function NotificationsRoute() {
  const { settings } = useApp();
  const announcement = settings?.announcement_enabled ? settings.announcement_text : "";

  return (
    <div className="max-w-xl mx-auto pb-6">
      <h2 className="text-xl font-semibold mb-5" style={{ color: C.navy }}>
        Notifications
      </h2>
      {announcement ? (
        <div className="bg-white rounded-2xl border p-4 flex gap-3 items-start" style={{ borderColor: C.tan }}>
          <div className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center" style={{ background: C.orangeT }}>
            <Megaphone size={18} style={{ color: C.orange }} />
          </div>
          <div>
            <p className="text-sm font-medium" style={{ color: C.navy }}>From Bookload</p>
            <p className="text-sm mt-0.5" style={{ color: C.muted }}>{announcement}</p>
          </div>
        </div>
      ) : (
        <EmptyState icon={Bell} title="You're all caught up" subtitle="Updates about Bookload will show up here." />
      )}
    </div>
  );
}
