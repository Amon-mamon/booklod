import type { BookloadProfile } from "./types";

// Store listing URLs are public (NEXT_PUBLIC_*). Each link is hidden when unset.
// Read with literal property names so Next can inline them at build time.
export const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL || "";
export const PLAY_STORE_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL || "";

export interface StoreLink {
  label: string;
  href: string;
}

export function storeLinks(): StoreLink[] {
  const links: StoreLink[] = [];
  if (isHttpsUrl(APP_STORE_URL)) links.push({ label: "App Store", href: APP_STORE_URL });
  if (isHttpsUrl(PLAY_STORE_URL)) links.push({ label: "Google Play", href: PLAY_STORE_URL });
  return links;
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** "Mar 5, 2027" for an ISO timestamp, or "" when missing/invalid. */
export function fmtIsoDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** Whole days from now until `iso` (0 when it's today or past), or null when missing. */
export function daysUntil(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const end = new Date(iso).getTime();
  if (Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - now) / 86_400_000));
}

type PlanFields = Pick<
  BookloadProfile,
  "plan" | "planStatus" | "readOnly" | "accessEndsAt" | "willRenew" | "bookLimit" | "extraSlots" | "baseLimit"
>;

/** One line describing when access ends or renews. Same wording as the mobile app. */
export function accessLine(profile: PlanFields, now = Date.now()): string {
  const date = fmtIsoDate(profile.accessEndsAt);
  if (profile.readOnly) return date ? `Access ended on ${date}.` : "Access has ended.";
  if (profile.plan === "free") {
    const days = daysUntil(profile.accessEndsAt, now);
    if (days === null) return "Free access lasts 3 months from sign-up.";
    const left = days === 1 ? "1 day" : `${days} days`;
    return date ? `${left} of free access left (until ${date}).` : `${left} of free access left.`;
  }
  if (!date) return "Active.";
  if (profile.planStatus === "canceled" || !profile.willRenew) return `Won't renew. Access ends on ${date}.`;
  return `Renews on ${date}.`;
}

/** True when the library can't take another book. */
export function atBookLimit(profile: Pick<BookloadProfile, "bookLimit">, bookCount: number): boolean {
  return typeof profile.bookLimit === "number" && bookCount >= profile.bookLimit;
}

/** Extra-slot note, e.g. "Includes 15 extra slots." / "15 extra slots apply again when Premium is active." */
export function extraSlotsNote(profile: PlanFields): string {
  const slots = profile.extraSlots ?? 0;
  if (slots <= 0) return "";
  const label = slots === 1 ? "1 extra slot" : `${slots} extra slots`;
  const active = profile.plan === "premium" && !profile.readOnly;
  return active ? `Includes ${label} from Permanent Library Expansions.` : `${label} from Permanent Library Expansions apply while Premium is active.`;
}

export const READ_ONLY_MESSAGE =
  "Your library is read-only. Get Bookload Premium in the Bookload app to edit it again.";
