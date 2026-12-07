import { apiFetch } from "../../shared/api-client";
import type { ReportDraft } from "../report-rules";
import type { ReportInput } from "../types";

/** Sends a problem report. Who sent it comes from the session on the server. */
export async function sendReport({ kind, message }: ReportDraft): Promise<void> {
  const report: ReportInput = { kind, message: message.trim(), platform: "web" };
  await apiFetch("/api/v1/reports", { method: "POST", body: JSON.stringify({ report }) });
}
