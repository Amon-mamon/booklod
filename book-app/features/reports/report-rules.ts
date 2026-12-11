import { looksLikeEmail } from "../auth/auth-errors";
import type { AdminReport, AdminReportList, PostReportReason, ReportFilter, ReportKind, ReportPlatform } from "./types";

// Same rules and wording as book-mobile-app/src/features/reports/report-rules.ts (tested there).

export const REPORT_MESSAGE_MIN = 10;
export const REPORT_MESSAGE_MAX = 2000;

export const REPORT_KIND_LABELS: Record<AdminReport["kind"], string> = {
  bug: "Something isn't working",
  idea: "I have an idea",
  other: "Something else",
  post: "Reported post",
};
export const REPORT_KINDS: ReportKind[] = ["bug", "idea", "other"];

/** Why a reader reports an Afterword post. Same labels as the API (lib/api/validation.ts). */
export const POST_REPORT_REASONS: { value: PostReportReason; label: string }[] = [
  { value: "spam", label: "Spam or advertising" },
  { value: "harassment", label: "Harassment or hate" },
  { value: "inappropriate", label: "Inappropriate content" },
  { value: "other", label: "Something else" },
];

export const REPORT_PLATFORM_LABELS: Record<ReportPlatform, string> = { web: "Web", ios: "iOS", android: "Android" };

export const REPORT_FILTERS: { value: ReportFilter; label: string; empty: string }[] = [
  { value: "open", label: "Open", empty: "No open reports." },
  { value: "resolved", label: "Resolved", empty: "No resolved reports." },
  { value: "all", label: "All", empty: "No reports yet." },
];

export interface ReportDraft {
  kind: ReportKind;
  message: string;
}
export const EMPTY_REPORT: ReportDraft = { kind: "bug", message: "" };

/** Counted like the API does: without spaces around it, and an emoji is 1, not 2. */
export const reportLength = (message: string) => Array.from(message.trim()).length;

/** Why the message can't be sent yet, or "" if it can. */
export function reportMessageError(message: string): string {
  const length = reportLength(message);
  if (length === 0) return "Tell us what happened first.";
  if (length < REPORT_MESSAGE_MIN) return `Please add a little more detail: at least ${REPORT_MESSAGE_MIN} characters.`;
  if (length > REPORT_MESSAGE_MAX) return `That's too long. Please shorten it to ${REPORT_MESSAGE_MAX} characters or fewer.`;
  return "";
}

/** For a report that couldn't be sent. */
export function reportSendError(error: unknown): string {
  if (error instanceof Error && error.name === "ApiRequestError") {
    const isRateLimit = "code" in error && error.code === "rate_limited";
    // The API's message says how long to wait.
    return isRateLimit ? `You can send up to 5 reports an hour. ${error.message}` : error.message;
  }
  return "Can't reach Booklod. Check your connection and try again.";
}

/**
 * A mailto: link to this address and nothing else: "?", "&" and "," are encoded,
 * so an address can't add recipients or a subject. Null if it isn't an address.
 */
export function mailtoUrl(email: string | null): string | null {
  if (!email || !looksLikeEmail(email)) return null;
  return `mailto:${email.split("@").map(encodeURIComponent).join("@")}`;
}

/** The "Reports" tab label, with the number of open reports once it's known. */
export function reportsTabLabel(openCount: number | undefined): string {
  if (!openCount) return openCount === 0 ? "Reports (0)" : "Reports";
  return `Reports (${openCount > 99 ? "99+" : openCount})`;
}

/**
 * A loaded list after one report was resolved or reopened: the report is updated,
 * or dropped if it no longer matches the filter.
 */
export function applyReportUpdate<T extends AdminReportList>(list: T, filter: ReportFilter, updated: AdminReport): T {
  const listed = list.reports.some((report) => report.id === updated.id);
  const matches = filter === "all" || filter === updated.status;
  return {
    ...list,
    reports: matches
      ? list.reports.map((report) => (report.id === updated.id ? updated : report))
      : list.reports.filter((report) => report.id !== updated.id),
    total: listed && !matches ? Math.max(0, list.total - 1) : list.total,
    openCount: Math.max(0, list.openCount + (updated.status === "open" ? 1 : -1)),
  };
}
