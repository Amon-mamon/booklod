import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReportListQuery, ReportStatus } from "../admin-validation";
import { ApiError, fromDatabaseError } from "../http";
import type { ReportInput } from "../validation";

// Every function here takes the service-role client: public.reports has no
// access for anon or authenticated. Message text is never logged.

export interface AdminReport {
  id: string;
  kind: ReportInput["kind"];
  message: string;
  platform: ReportInput["platform"];
  appVersion: string | null;
  status: ReportStatus;
  createdAt: string;
  resolvedAt: string | null;
  /** The reported Afterword post (kind "post"), else null. */
  post: { id: string; bookTitle: string; body: string; authorName: string | null } | null;
  user: { id: string; email: string | null; name: string | null };
}

/** `userId` must come from the verified token, never from the body. */
export async function createReport(service: SupabaseClient, userId: string, report: ReportInput) {
  const { data, error } = await service
    .from("reports")
    .insert({
      user_id: userId,
      kind: report.kind,
      message: report.message,
      platform: report.platform,
      app_version: report.appVersion,
      ...(report.postId ? { post_id: report.postId } : {}),
    })
    .select("id, created_at")
    .single();
  if (error && report.postId) {
    if (error.code === "23505") throw new ApiError("conflict", "You've already reported this post.");
    if (error.code === "23503") throw new ApiError("not_found", "This post no longer exists.");
  }
  // Only the code: Postgres error details can quote the failing row, and
  // fromDatabaseError logs what it's given.
  if (error) throw fromDatabaseError({ code: error.code }, "Unable to send your report.");
  return { id: String(data.id), createdAt: String(data.created_at) };
}

export interface FlaggedPost {
  id: string;
  postId: string;
  reason: string;
  createdAt: string;
  bookTitle: string;
  /** The start of the post. */
  excerpt: string;
}

const FLAGGED_POSTS_LIMIT = 50;
const EXCERPT_LENGTH = 300;

/** Newest open post reports, for GET /automation/flagged-posts. Never includes who reported or wrote the post. */
export async function listFlaggedPosts(service: SupabaseClient): Promise<FlaggedPost[]> {
  const { data, error } = await service
    .from("reports")
    .select("id, post_id, message, created_at, post:afterword_posts(book_title, body)")
    .eq("kind", "post")
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(FLAGGED_POSTS_LIMIT);
  if (error) throw fromDatabaseError({ code: error.code }, "Unable to list flagged posts.");
  const rows = (data || []) as unknown as {
    id: string;
    post_id: string;
    message: string;
    created_at: string;
    post: { book_title: string; body: string } | null;
  }[];
  return rows.map((row) => ({
    id: row.id,
    postId: row.post_id,
    reason: row.message,
    createdAt: row.created_at,
    bookTitle: row.post?.book_title ?? "",
    excerpt: Array.from(row.post?.body ?? "").slice(0, EXCERPT_LENGTH).join(""),
  }));
}

/** Callers must have passed requireAdmin. */
export async function listReports(admin: SupabaseClient, query: ReportListQuery) {
  const { data, error } = await admin.rpc("admin_list_reports", {
    p_status: query.status,
    p_limit: query.limit,
    p_offset: query.offset,
  });
  if (error) throw fromDatabaseError(error, "Unable to list reports.");
  const result = data as { reports: AdminReport[]; total: number; openCount: number };
  return { reports: result.reports, total: result.total, openCount: result.openCount };
}

/** Callers must have passed requireAdmin. */
export async function setReportStatus(admin: SupabaseClient, reportId: string, status: ReportStatus) {
  const { data, error } = await admin.rpc("admin_set_report_status", { p_id: reportId, p_status: status });
  // Only the code, as in createReport.
  if (error) throw fromDatabaseError({ code: error.code }, "Unable to update that report.");
  if (!data) throw new ApiError("not_found", "Report not found.");
  return data as AdminReport;
}
