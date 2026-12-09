// The bell dot shows only for an announcement the user hasn't opened yet.
// Same rules on the web (book-app/features/notifications/announcement.ts).

export const SEEN_ANNOUNCEMENT_KEY = "booklod.seenAnnouncement";

interface AnnouncementSettings {
  announcement_enabled: boolean;
  announcement_text: string;
}

/** The announcement on show right now, or "" when there is none. */
export function currentAnnouncement(settings: AnnouncementSettings | null | undefined): string {
  return settings?.announcement_enabled ? settings.announcement_text.trim() : "";
}

/** True when there is an announcement and its text differs from the last one opened. */
export function hasUnseenAnnouncement(settings: AnnouncementSettings | null | undefined, seenText: string | null | undefined): boolean {
  const text = currentAnnouncement(settings);
  return Boolean(text) && text !== (seenText ?? null);
}
