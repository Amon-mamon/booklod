export type BookFormat = "Physical" | "E-book" | "Kindle";
export type ReadingStatus = "toread" | "reading" | "done";
export type OwnershipStatus = "have" | "lent" | "given" | "none" | "";

export interface BookRecord {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  format?: BookFormat;
  ownershipStatus?: OwnershipStatus;
  ownershipDetail?: string;
  readingStatus?: ReadingStatus;
  startDate?: string;
  endDate?: string;
  lastPageRead?: number | string;
  review?: string;
  notes?: string;
  publisher?: string;
  edition?: string;
  editionFormat?: string;
  pubDate?: string;
  isbn?: string;
  isbn10?: string;
  isbn13?: string;
  pageCount?: number | string;
  language?: string;
  description?: string;
  coverUrl?: string;
  externalSource?: string;
  externalId?: string;
  [field: string]: string | number | undefined;
}

export type PlanId = "free" | "premium";
export type PlanStatus = "active" | "canceled" | "expired";
export type BillingSource = "default" | "admin" | "payment";

export interface BookloadProfile {
  name: string;
  email: string;
  provider: string;
  avatarInitial: string;
  photoUrl: string;
  notifications: {
    readingReminders: boolean;
    bookUpdates: boolean;
    productUpdates: boolean;
  };
  shareEnabled: boolean;
  shareCode: string;

  // Server-owned fields: computed by plan_for_user() on every request and
  // never written to profiles.data. See docs/plans-and-billing.md.
  /** "free" (3 months from signup) or "premium". */
  plan: PlanId;
  /** Display name of the plan. */
  planName: string;
  /** Whether sharing is available right now (false while read-only). */
  canShare: boolean;
  /** Effective book limit (base + purchased slots while Premium is active). */
  bookLimit: number;
  /** The plan's own limit: 5 (Free) or 100 (Premium). */
  baseLimit: number;
  /** Purchased permanent slots, shown even when Premium is not active. */
  extraSlots: number;
  /** canceled = won't renew, still active until accessEndsAt. */
  planStatus: PlanStatus;
  /** Read-Only Mode: no add, edit or delete of books. */
  readOnly: boolean;
  /** ISO date: end of the free period or of the paid period. */
  accessEndsAt: string | null;
  /** ISO date: only set while readOnly. */
  retentionEndsAt: string | null;
  willRenew: boolean;
  billingSource: BillingSource;
}

export interface ToastMessage {
  message: string;
  type: "success" | "error";
  id: number;
}

export type AuthMethod = "Google" | "Apple" | "Email";

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return fallback;
}
