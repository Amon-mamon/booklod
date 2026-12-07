"use client";
import { C } from "../../../app/components/theme";
import { ModalProps } from "./modal-types";

export function HelpModal({ onClose, onReport, supportEmail = "" }: ModalProps & { onReport: () => void; supportEmail?: string }) {
  const items = [
    { title: "Adding a book", body: "Tap the + button, search by title, and select a match — or enter details manually." },
    { title: "Tracking what you own", body: "Set a book's ownership to Have It, Lent Out, Given Away, or No Longer Have It from its detail page." },
    { title: "Your reading digest", body: "The Digest tab shows what you've finished, what's in progress, and a month-by-month view." },
  ];
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
      style={{ background: "rgba(27,42,58,0.45)" }}
      onClick={onClose}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-semibold mb-3" style={{ color: C.navy }}>Help & Support</h3>
        <div className="space-y-3">
          {items.map((it) => (
            <div key={it.title}>
              <p className="text-sm font-medium" style={{ color: C.navy }}>{it.title}</p>
              <p className="text-xs mt-0.5" style={{ color: C.muted }}>{it.body}</p>
            </div>
          ))}
          {supportEmail && (
            <div>
              <p className="text-sm font-medium" style={{ color: C.navy }}>Still stuck?</p>
              <p className="text-xs mt-0.5" style={{ color: C.muted }}>
                Email us at{" "}
                <a href={`mailto:${supportEmail}`} className="underline" style={{ color: C.green }}>
                  {supportEmail}
                </a>
              </p>
            </div>
          )}
        </div>
        <button
          onClick={onReport}
          className="w-full min-h-[44px] rounded-xl border py-2.5 text-sm font-medium mt-5"
          style={{ borderColor: C.tan, color: C.navy }}
        >
          Report a problem
        </button>
        <button onClick={onClose} className="w-full rounded-xl py-2.5 text-sm font-semibold text-white mt-2" style={{ background: C.navy }}>
          Close
        </button>
      </div>
    </div>
  );
}
