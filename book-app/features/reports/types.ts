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
