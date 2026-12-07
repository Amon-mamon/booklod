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
    })
    .select("id, created_at")
    .single();
  // Only the code: Postgres error details can quote the failing row, and
  // fromDatabaseError logs what it's given.
  if (error) throw fromDatabaseError({ code: error.code }, "Unable to send your report.");
  return { id: String(data.id), createdAt: String(data.created_at) };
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
