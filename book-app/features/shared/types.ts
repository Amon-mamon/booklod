export type BookFormat = "Physical" | "E-book" | "Kindle";
export type ReadingStatus = "toread" | "reading" | "done";
export type OwnershipStatus = "have" | "lent" | "given" | "none" | "";

/** Formats a user can pick. "Kindle" is a legacy stored value, now an E-book with source "kindle". */
export const SELECTABLE_FORMATS = ["Physical", "E-book"] as const satisfies readonly BookFormat[];

/** Where an E-book lives. Required (in the app) when format is "E-book". */
export const EBOOK_SOURCES = [
  { value: "kindle", label: "Kindle" },
  { value: "apple_books", label: "Apple Books" },
  { value: "google_play_books", label: "Google Play Books" },
  { value: "website", label: "Website URL" },
  { value: "app", label: "App" },
] as const;
export type EbookSourceType = (typeof EBOOK_SOURCES)[number]["value"];

/** Predefined book categories, in display order. One per book (optional). */
export const BOOK_CATEGORIES = [
  "Fiction",
  "Romance",
  "Fantasy",
  "Science Fiction",
  "Mystery & Thriller",
  "Horror",
  "Historical Fiction",
  "Young Adult",
  "Children's Books",
  "Biography & Memoir",
  "Self-Help",
  "Business & Economics",
  "Psychology",
  "Philosophy",
  "History",
  "Science & Technology",
  "Religion & Spirituality",
  "Education & Reference",
  "Poetry",
  "Comics & Graphic Novels",
  "Travel",
  "Cooking & Food",
  "Art & Photography",
  "Health & Fitness",
] as const;
export type BookCategory = (typeof BOOK_CATEGORIES)[number];

export interface BookRecord {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  /** One of BOOK_CATEGORIES, or "" when cleared. */
  category?: BookCategory | "";
  format?: BookFormat;
  /** Set when format is "E-book"; kept (hidden) if the format later changes. */
  ebookSourceType?: EbookSourceType | "";
  /** App name (source "app") or website URL (source "website"). */
  ebookSourceReference?: string;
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

export interface BooklodProfile {
  name: string;
  /**
   * Server-owned: the one-time name screen was answered (name chosen or skipped).
   * False for profiles from before that screen. Only `true` can be sent in PATCH /me.
   */
  namePromptDone: boolean;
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

export type OAuthProvider = "Google" | "Apple";

// ---------------------------------------------------------------------------
// Afterword (book-centered community): book-app/app/api/v1/afterword
// ---------------------------------------------------------------------------
export interface AfterwordAuthor {
  id: string;
  name: string;
  /** https URL, or an API path ("/api/v1/afterword/avatars/...") to prefix with the API origin. "" = none. */
  photoUrl: string;
}

/** The Open Library work a post is about. */
export interface AfterwordBook {
  /** Open Library work key, e.g. "/works/OL45883W". */
  key: string;
  title: string;
  author: string;
  /** Open Library cover id (covers.openlibrary.org/b/id/<id>-M.jpg), or null. */
  coverId: number | null;
}

export interface AfterwordPost {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  book: AfterwordBook;
  author: AfterwordAuthor;
  /** Comments plus replies. */
  commentCount: number;
  isMine: boolean;
}

export interface AfterwordComment {
  id: string;
  postId: string;
  /** null for a comment on the post; the comment's id for a reply. */
  parentId: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  author: AfterwordAuthor;
  isMine: boolean;
}

/** A level-1 comment with its replies (level 2), oldest first. */
export interface AfterwordThread extends AfterwordComment {
  replies: AfterwordComment[];
}

export interface AfterwordFeedPage {
  posts: AfterwordPost[];
  /** Pass as ?cursor= to load older posts; null when there are no more. */
  nextCursor: string | null;
}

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
