"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Check, Loader2 } from "lucide-react";
import { C } from "../../../app/components/theme";
import { inputClass, inputStyle } from "../../../app/components/ui/formStyles";
import { sendReport } from "../data/reports-repository";
import {
  EMPTY_REPORT,
  REPORT_KINDS,
  REPORT_KIND_LABELS,
  REPORT_MESSAGE_MAX,
  REPORT_MESSAGE_MIN,
  reportLength,
  reportMessageError,
  reportSendError,
  type ReportDraft,
} from "../report-rules";

const DANGER = "#B23A3A";

interface ReportModalProps {
  /** Kept by the page, so an unsent report is still there after closing. */
  draft: ReportDraft;
  onDraftChange: (draft: ReportDraft) => void;
  onClose: () => void;
}

export function ReportModal({ draft, onDraftChange, onClose }: ReportModalProps) {
  const id = useId();
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [tried, setTried] = useState(false);
  const [sendError, setSendError] = useState("");
  const inFlight = useRef(false);
  const messageRef = useRef<HTMLTextAreaElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  // Focus moves into the modal, and back to the row that opened it afterwards.
  useEffect(() => {
    const opener = document.activeElement;
    messageRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  useEffect(() => {
    if (sent) closeRef.current?.focus();
  }, [sent]);

  const messageError = tried ? reportMessageError(draft.message) : "";
  const close = () => {
    if (!inFlight.current) onClose();
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    setTried(true);
    setSendError("");
    if (reportMessageError(draft.message)) {
      messageRef.current?.focus();
      return;
    }
    inFlight.current = true;
    setSending(true);
    try {
      await sendReport(draft);
      onDraftChange(EMPTY_REPORT);
      setSent(true);
    } catch (error: unknown) {
      setSendError(reportSendError(error));
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
      style={{ background: "rgba(27,42,58,0.45)" }}
      onClick={close}
      onKeyDown={(e) => e.key === "Escape" && close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {sent ? (
          <div className="text-center py-4">
            <div className="w-10 h-10 rounded-full mx-auto mb-3 flex items-center justify-center" style={{ background: C.greenT }}>
              <Check size={18} style={{ color: C.green }} />
            </div>
            <div role="status">
              <h3 id={`${id}-title`} className="text-base font-semibold" style={{ color: C.navy }}>Thank you!</h3>
              <p className="text-sm mt-1" style={{ color: C.navy }}>Your report was sent. It helps us make Booklod better.</p>
            </div>
            <button
              ref={closeRef}
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl py-2.5 text-sm font-semibold text-white mt-5"
              style={{ background: C.navy }}
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <h3 id={`${id}-title`} className="text-base font-semibold mb-3" style={{ color: C.navy }}>Report a problem</h3>
            <fieldset disabled={sending} className="mb-3">
              <legend className="text-sm font-medium mb-1" style={{ color: C.navy }}>What is it about?</legend>
              {REPORT_KINDS.map((kind) => (
                <label key={kind} className="flex min-h-[44px] items-center gap-2.5 text-sm cursor-pointer" style={{ color: C.navy }}>
                  <input
                    type="radio"
                    name={`${id}-kind`}
                    checked={draft.kind === kind}
                    onChange={() => onDraftChange({ ...draft, kind })}
                    style={{ accentColor: C.green }}
                  />
                  {REPORT_KIND_LABELS[kind]}
                </label>
              ))}
            </fieldset>

            <label htmlFor={`${id}-message`} className="block text-sm font-medium mb-1" style={{ color: C.navy }}>
              Your message
            </label>
            <textarea
              id={`${id}-message`}
              ref={messageRef}
              rows={5}
              required
              readOnly={sending}
              value={draft.message}
              onChange={(e) => onDraftChange({ ...draft, message: e.target.value })}
              placeholder="What happened, and what did you expect to happen?"
              aria-invalid={!!messageError}
              aria-describedby={`${messageError ? `${id}-error ` : ""}${id}-count ${id}-note`}
              className={inputClass}
              style={{ ...inputStyle, borderColor: messageError ? DANGER : C.tan }}
            />
            {messageError && (
              <p id={`${id}-error`} role="alert" className="text-xs mt-1" style={{ color: DANGER }}>{messageError}</p>
            )}
            <p id={`${id}-count`} className="flex justify-between gap-2 text-xs mt-1" style={{ color: C.navy }}>
              <span>At least {REPORT_MESSAGE_MIN} characters</span>
              <span>{reportLength(draft.message)} / {REPORT_MESSAGE_MAX}</span>
            </p>
            <p id={`${id}-note`} className="text-xs mt-3 rounded-lg px-3 py-2 leading-relaxed" style={{ background: C.cream, color: C.navy }}>
              We&apos;ll also get your account email and see that you&apos;re using the web app. Please don&apos;t include
              passwords or codes.
            </p>
            {sendError && (
              <p role="alert" className="text-xs mt-3 rounded-lg px-3 py-2" style={{ background: "#FDECEC", color: DANGER }}>{sendError}</p>
            )}
            <div className="flex gap-2 mt-4">
              <button
                type="button"
                onClick={close}
                disabled={sending}
                className="flex-1 min-h-[44px] rounded-xl border py-2.5 text-sm font-medium disabled:opacity-50"
                style={{ borderColor: C.tan, color: C.navy }}
              >
                Cancel
              </button>
              {/* aria-disabled, not disabled: the button keeps focus if sending fails. submit() blocks double sends. */}
              <button
                type="submit"
                aria-disabled={sending}
                className="flex-1 min-h-[44px] rounded-xl py-2.5 text-sm font-semibold text-white aria-disabled:opacity-50 flex items-center justify-center gap-1.5"
                style={{ background: C.orange }}
              >
                {sending && <Loader2 size={14} className="animate-spin" />}
                {sending ? "Sending…" : "Send"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
