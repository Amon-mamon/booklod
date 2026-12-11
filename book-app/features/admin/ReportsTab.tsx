"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { C } from "../../app/components/theme";
import { Pill } from "../../app/components/ui/Pill";
import { REPORT_FILTERS, REPORT_KIND_LABELS, REPORT_PLATFORM_LABELS, mailtoUrl } from "../reports/report-rules";
import type { AdminReport } from "../reports/types";
import { getErrorMessage } from "../shared/types";
import { Card, ErrorBox, GhostButton, Pager, type Toast } from "./admin-ui";
import type { AdminReports } from "./useAdminReports";

const fmtDateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function ReportsTab({ reports, showToast }: { reports: AdminReports; showToast: Toast }) {
  const { filter, offset, list, loading, error } = reports;

  return (
    <div>
      <div role="group" aria-label="Filter reports" className="flex gap-1.5 mb-3">
        {REPORT_FILTERS.map(({ value, label }) => {
          const active = filter === value;
          return (
            <button
              key={value}
              onClick={() => reports.setFilter(value)}
              aria-pressed={active}
              className="rounded-full px-3 py-1.5 text-xs font-medium"
              style={{
                background: active ? C.green : "white",
                color: active ? "white" : C.navy,
                border: `1px solid ${active ? C.green : C.tan}`,
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {error && <ErrorBox message={error} onRetry={reports.reload} />}

      {loading && (
        <div role="status" aria-label="Loading reports" className="py-10 flex justify-center">
          <Loader2 className="animate-spin" size={18} style={{ color: C.green }} />
        </div>
      )}
      {list?.reports.length === 0 && (
        <Card>
          <p className="text-sm text-center py-6" style={{ color: C.muted }}>
            {REPORT_FILTERS.find((f) => f.value === filter)?.empty}
          </p>
        </Card>
      )}
      {list?.reports.map((report) => (
        <ReportCard key={report.id} report={report} setStatus={reports.setStatus} showToast={showToast} />
      ))}
      {list && <Pager offset={offset} total={list.total} onChange={reports.setOffset} />}
    </div>
  );
}

interface ReportCardProps {
  report: AdminReport;
  setStatus: AdminReports["setStatus"];
  showToast: Toast;
}

function ReportCard({ report, setStatus, showToast }: ReportCardProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isOpen = report.status === "open";
  const { name, email } = report.user;
  const mailto = mailtoUrl(email);

  async function toggle() {
    setBusy(true);
    setError("");
    try {
      await setStatus(report.id, isOpen ? "resolved" : "open");
      showToast(isOpen ? "Report marked as resolved" : "Report reopened");
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to update that report."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <Pill color={report.kind === "bug" ? C.orangeT : C.navyT} textColor={C.navy}>{REPORT_KIND_LABELS[report.kind]}</Pill>
        {!isOpen && <Pill color={C.greenT} textColor={C.navy}>Resolved</Pill>}
      </div>
      {/* Written by a user: plain text only. */}
      <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]" style={{ color: C.navy }}>{report.message}</p>
      {report.post && (
        <div className="mt-2 rounded-xl px-3 py-2" style={{ background: C.cream, color: C.navy }}>
          <p className="text-xs font-semibold [overflow-wrap:anywhere]">Post by {report.post.authorName || "No name"} about {report.post.bookTitle}</p>
          <p className="text-sm mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{report.post.body}</p>
        </div>
      )}
      <div className="text-xs mt-3 space-y-0.5 [overflow-wrap:anywhere]" style={{ color: C.navy }}>
        <p>
          {report.kind === "post" ? "Reported by " : ""}{name || "No name"} ·{" "}
          {mailto ? <a href={mailto} className="underline">{email}</a> : email || "No email"}
        </p>
        <p>
          {REPORT_PLATFORM_LABELS[report.platform]}
          {report.appVersion ? ` ${report.appVersion}` : ""} · <time dateTime={report.createdAt}>{fmtDateTime(report.createdAt)}</time>
        </p>
        {report.resolvedAt && (
          <p>
            Resolved <time dateTime={report.resolvedAt}>{fmtDateTime(report.resolvedAt)}</time>
          </p>
        )}
      </div>
      <div className="mt-3">
        {error && <ErrorBox message={error} />}
        <GhostButton onClick={toggle} disabled={busy}>
          {busy && <Loader2 size={13} className="animate-spin" />}
          {isOpen ? "Mark as resolved" : "Reopen"}
        </GhostButton>
      </div>
    </Card>
  );
}
