// Data shapes shared with the web app and API (book-app/features/shared/types.ts).
// Keep these in sync with the API contract.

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
  createdAt?: number;
}

/** What the client sends when creating/updating a book (id comes from the URL). */
export type BookInput = Omit<BookRecord, "id" | "createdAt">;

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
  // Server-owned plan fields (docs/plans-and-billing.md). Never sent back in a PATCH.
  plan: "free" | "premium";
  /** Display name of the plan. */
  planName: string;
  /** Whether Share Your Shelf is available (false once the account is read-only). */
  canShare: boolean;
  /** Effective book limit right now. */
  bookLimit: number;
  /** 5 (Free) or 100 (Premium). */
  baseLimit: number;
  /** Purchased permanent slots. Only count while Premium is active. */
  extraSlots: number;
  /** "canceled" = won't renew but still active until accessEndsAt. */
  planStatus: "active" | "canceled" | "expired";
  /** Read-Only Mode: no add, edit or delete of books. */
  readOnly: boolean;
  /** ISO. End of the Free period or the paid period. Null for admin grants without an end. */
  accessEndsAt: string | null;
  /** ISO. Only set when readOnly: how long the data is kept. */
  retentionEndsAt: string | null;
  willRenew: boolean;
  billingSource: "default" | "admin" | "payment";
  shareEnabled: boolean;
  shareCode: string;
}

export type ProfilePatch = Partial<Pick<BooklodProfile, "name" | "photoUrl">> & {
  notifications?: Partial<BooklodProfile["notifications"]>;
  /** "Skip for now" on the name screen. Only true is accepted. */
  namePromptDone?: true;
};

export interface LibrarySnapshot {
  books: BookRecord[];
  revision: number;
}

export interface ReadingDigest {
  year: number;
  totals: { finished: number; reading: number; toRead: number; lentOut: number };
  months: { month: number; label: string; finished: number; reading: number }[];
  finished: { id: string; title: string; author: string; endDate: string; coverUrl: string }[];
}

export interface BookSearchResult {
  workKey: string;
  title: string;
  subtitle: string;
  authors: string[];
  firstPublishYear: number | null;
  publisher: string;
  isbn10: string;
  isbn13: string;
  pageCount: number | null;
  language: string;
  coverUrl: string;
  coverThumbUrl: string;
}

export interface BookEdition {
  key: string;
  format: string;
  publisher: string;
  publishDate: string;
  isbn10: string;
  isbn13: string;
  pageCount: number | string;
}

export interface SharedShelf {
  ownerName: string;
  updatedAt?: number;
  books: {
    title: string;
    author?: string;
    format?: BookFormat;
    readingStatus?: ReadingStatus;
    ownershipStatus?: OwnershipStatus;
  }[];
}

// ---------------------------------------------------------------------------
// Plans, settings and admin (book-app/app/api/v1/plans, /settings, /admin/*)
// ---------------------------------------------------------------------------
export type BillingInterval = "one_time" | "month" | "year";

export interface Plan {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  billingInterval: BillingInterval;
  bookLimit: number | null;
  canShare: boolean;
  selfService: boolean;
  isActive: boolean;
  sortOrder: number;
  features: string[];
  kind: "plan" | "addon";
  /** Book slots an add-on grants (null for plans). */
  slots: number | null;
  /** App Store / Google Play product id (same on both stores), or null. */
  storeProductId: string | null;
}

export interface AdminPlan extends Plan {
  subscriberCount: number;
}

export interface AppSettings {
  announcement_enabled: boolean;
  announcement_text: string;
  support_email: string;
  pricing_footnote: string;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  lastSignInAt: string | null;
  planId: string;
  status: string;
  currentPeriodEnd: string | null;
  source: string;
  isAdmin: boolean;
  bookCount: number;
}

export interface AdminUserDetail {
  id: string;
  email: string;
  provider: string;
  createdAt: string;
  lastSignInAt: string | null;
  name: string;
  isAdmin: boolean;
  bookCount: number;
  shareEnabled: boolean;
  effectivePlan: { id: string; name: string } | null;
  subscription: {
    planId: string;
    status: string;
    currentPeriodEnd: string | null;
    source: string;
    note: string;
    updatedAt: string;
  } | null;
}

// Problem reports (book-app/app/api/v1/reports, /admin/reports)
export type ReportKind = "bug" | "idea" | "other";
export type ReportPlatform = "web" | "ios" | "android";
export type ReportStatus = "open" | "resolved";
export type ReportFilter = ReportStatus | "all";

/** Body of POST /reports. */
export interface ReportInput {
  kind: ReportKind;
  message: string;
  platform: ReportPlatform;
  appVersion?: string;
}

export type PostReportReason = "spam" | "harassment" | "inappropriate" | "other";

/** Body of POST /reports about an Afterword post. */
export interface PostReportInput {
  kind: "post";
  postId: string;
  reason: PostReportReason;
  platform: ReportPlatform;
  appVersion?: string;
}

export interface AdminReport {
  id: string;
  kind: ReportKind | "post";
  message: string;
  platform: ReportPlatform;
  appVersion: string | null;
  status: ReportStatus;
  createdAt: string;
  resolvedAt: string | null;
  /** The reported Afterword post, when kind is "post". */
  post?: { id: string; bookTitle: string; body: string; authorName: string | null } | null;
  user: { id: string; email: string | null; name: string | null };
}

export interface AdminReportList {
  /** Newest first. */
  reports: AdminReport[];
  /** Reports that match the filter. */
  total: number;
  /** All open reports, whatever the filter. */
  openCount: number;
}

// "Your Year in Books" (book-app/app/api/v1/recap)
export interface RecapSlide {
  /** 1 to 5. */
  index: number;
  title: string;
  /** Everything the image says, for people who can't see it. */
  alt: string;
}

export interface Recap {
  year: number;
  /** YYYY-MM-DD, both included. */
  start: string;
  end: string;
  slides: RecapSlide[];
}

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
