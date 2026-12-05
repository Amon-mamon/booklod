import { ApiRequestError } from "@/api/client";
import type { BookloadProfile } from "@/types/bookload";

export type UpgradeReason = "read_only" | "book_limit_reached";

/** API errors that should show the upgrade prompt instead of a plain error toast. */
export function upgradeReason(error: unknown): UpgradeReason | null {
  if (!(error instanceof ApiRequestError)) return null;
  return error.code === "read_only" || error.code === "book_limit_reached" ? error.code : null;
}

export function isPremiumActive(profile: Pick<BookloadProfile, "plan" | "readOnly">): boolean {
  return profile.plan === "premium" && !profile.readOnly;
}

/** "Dec 5, 2026" from an ISO timestamp, or "" if missing/invalid. */
export function fmtTimestamp(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** Whole days until `value` (0 when past or missing). */
export function daysUntil(value: string | null | undefined, now = Date.now()): number {
  if (!value) return 0;
  const end = new Date(value).getTime();
  if (Number.isNaN(end)) return 0;
  return Math.max(0, Math.ceil((end - now) / 86_400_000));
}

/** One line about when the current access ends or renews. */
export function planTimingLine(profile: BookloadProfile, now = Date.now()): string {
  const end = fmtTimestamp(profile.accessEndsAt);
  if (profile.readOnly) return end ? `Your plan ended on ${end}.` : "Your plan has ended.";
  if (profile.plan === "free") {
    const days = daysUntil(profile.accessEndsAt, now);
    if (!end) return "Free plan";
    return `${days} ${days === 1 ? "day" : "days"} of Free access left (ends ${end}).`;
  }
  if (!profile.accessEndsAt) return "Premium with no end date.";
  if (profile.planStatus === "canceled" || !profile.willRenew) return `Won't renew. Premium ends on ${end}.`;
  return `Renews on ${end}.`;
}

export function readOnlyMessage(profile: Pick<BookloadProfile, "retentionEndsAt">): string {
  const keptUntil = fmtTimestamp(profile.retentionEndsAt);
  return (
    "Your library is read-only. You can view your books, but not add, edit or delete them." +
    (keptUntil ? ` Your data is kept until ${keptUntil}.` : "") +
    " Get Bookload Premium to edit it again."
  );
}
