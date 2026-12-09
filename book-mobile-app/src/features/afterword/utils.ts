import { env } from "@/config/env";

/** Open Library cover image for a stored cover id. */
export function coverUrl(coverId: number | null | undefined, size: "S" | "M" | "L" = "M"): string {
  return coverId ? `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg` : "";
}

/** Avatar URLs from the API are https URLs or API paths that need the API origin. */
export function avatarSource(photoUrl: string): string {
  if (!photoUrl) return "";
  return photoUrl.startsWith("/") ? `${env.apiUrl}${photoUrl}` : photoUrl;
}

/** "Just now", "5m ago", "2h ago", "3d ago", then a short date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  const date = new Date(then);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}),
  });
}

/** Full date and time, e.g. "Dec 9, 2026, 3:04 PM". Shown on a post's own page. */
export function fullDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** True when the item was edited after it was created (ignores the insert itself). */
export function wasEdited(item: { createdAt: string; updatedAt: string }): boolean {
  return new Date(item.updatedAt).getTime() - new Date(item.createdAt).getTime() > 1000;
}
