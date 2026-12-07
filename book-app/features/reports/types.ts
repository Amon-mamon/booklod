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

export interface AdminReport {
  id: string;
  kind: ReportKind;
  message: string;
  platform: ReportPlatform;
  appVersion: string | null;
  status: ReportStatus;
  createdAt: string;
  resolvedAt: string | null;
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
