"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { C } from "../../../app/components/theme";
import { useApp } from "../../app/AppShell";
import { sendPostReport } from "../../reports/data/reports-repository";
import { POST_REPORT_REASONS, reportSendError } from "../../reports/report-rules";
import type { PostReportReason } from "../../reports/types";

/** Asks why, then reports someone else's post to the moderators. */
export function ReportPostModal({ postId, onClose }: { postId: string; onClose: () => void }) {
  const id = useId();
  const { showToast } = useApp();
  const [reason, setReason] = useState<PostReportReason | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  // Focus moves into the modal, and back to the button that opened it afterwards.
  useEffect(() => {
    const opener = document.activeElement;
    cancelRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  async function send() {
    if (!reason || sending) return;
    setSending(true);
    setError("");
    try {
      await sendPostReport(postId, reason);
      showToast("Thanks. We'll review this post.");
      onClose();
    } catch (e) {
      setError(reportSendError(e));
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
      style={{ background: "rgba(27,42,58,0.45)" }}
      onClick={() => !sending && onClose()}
      onKeyDown={(e) => e.key === "Escape" && !sending && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} className="w-full max-w-sm rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <h3 id={`${id}-title`} className="mb-3 text-base font-semibold" style={{ color: C.navy }}>Report post</h3>
        <fieldset disabled={sending}>
          <legend className="text-sm font-medium mb-1" style={{ color: C.navy }}>What&apos;s wrong with it?</legend>
          {POST_REPORT_REASONS.map(({ value, label }) => (
            <label key={value} className="flex min-h-[44px] items-center gap-2.5 text-sm cursor-pointer" style={{ color: C.navy }}>
              <input type="radio" name={`${id}-reason`} checked={reason === value} onChange={() => setReason(value)} style={{ accentColor: C.green }} />
              {label}
            </label>
          ))}
        </fieldset>
        {error && <p role="alert" className="text-xs mt-3 rounded-lg px-3 py-2" style={{ background: "#FDECEC", color: "#B23A3A" }}>{error}</p>}
        <div className="mt-5 flex gap-2">
          <button ref={cancelRef} onClick={onClose} disabled={sending} className="flex-1 rounded-xl border py-2.5 text-sm font-medium" style={{ borderColor: C.tan, color: C.navy }}>
            Cancel
          </button>
          <button
            onClick={send}
            disabled={!reason || sending}
            className="flex-1 rounded-xl py-2.5 text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50"
            style={{ background: "#B23A3A" }}
          >
            {sending && <Loader2 size={14} className="animate-spin" />} Report
          </button>
        </div>
      </div>
    </div>
  );
}
