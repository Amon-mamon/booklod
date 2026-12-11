import { apiFetch } from "../../shared/api-client";
import type { ReportDraft } from "../report-rules";
import type { PostReportInput, PostReportReason, ReportInput } from "../types";

/** Sends a problem report. Who sent it comes from the session on the server. */
export async function sendReport({ kind, message }: ReportDraft): Promise<void> {
  const report: ReportInput = { kind, message: message.trim(), platform: "web" };
  await apiFetch("/api/v1/reports", { method: "POST", body: JSON.stringify({ report }) });
}

/** Reports someone else's Afterword post to the moderators. */
export async function sendPostReport(postId: string, reason: PostReportReason): Promise<void> {
  const report: PostReportInput = { kind: "post", postId, reason, platform: "web" };
  await apiFetch("/api/v1/reports", { method: "POST", body: JSON.stringify({ report }) });
}
