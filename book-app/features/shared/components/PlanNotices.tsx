"use client";
import Link from "next/link";
import { Lock, Smartphone, Sparkles } from "lucide-react";
import { C } from "../../../app/components/theme";
import { fmtIsoDate, storeLinks } from "../plan";
import type { PlanLimitCode } from "../api-client";

// ---------------------------------------------------------------------------
// Store links: "Get the Bookload app". Renders nothing when no store URL is set.
// ---------------------------------------------------------------------------
export function StoreLinks({ dark = false, className = "" }: { dark?: boolean; className?: string }) {
  const links = storeLinks();
  if (links.length === 0) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold"
          style={{ background: dark ? C.orange : C.navy, color: "white" }}
        >
          <Smartphone size={15} aria-hidden />
          {link.label}
        </a>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Read-Only Mode banner (library, book pages, profile).
// ---------------------------------------------------------------------------
export function ReadOnlyBanner({ retentionEndsAt, className = "" }: { retentionEndsAt?: string | null; className?: string }) {
  const keptUntil = fmtIsoDate(retentionEndsAt);
  return (
    <div role="status" className={`rounded-2xl px-4 py-3.5 ${className}`} style={{ background: C.orangeT, border: `1px solid ${C.tan}` }}>
      <p className="text-sm font-semibold flex items-center gap-1.5" style={{ color: C.navy }}>
        <Lock size={14} aria-hidden style={{ color: C.orange }} /> Your library is read-only
      </p>
      <p className="text-xs mt-1 leading-relaxed" style={{ color: C.navy }}>
        You can view your books, but you can&apos;t add, edit or delete them. Get Bookload Premium in the
        Bookload app to edit your library again.
        {keptUntil ? ` Your library is kept until ${keptUntil}.` : ""}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Upgrade prompt, shown when the API answers read_only / book_limit_reached
// (or when the client already knows the action would be refused).
// ---------------------------------------------------------------------------
export interface UpgradePrompt {
  code: PlanLimitCode;
  /** The API's error.message, when the prompt comes from a failed request. */
  message?: string;
  /** Current plan, to pick the right upgrade note. */
  plan?: "free" | "premium";
}

export function UpgradePromptModal({ prompt, onClose }: { prompt: UpgradePrompt; onClose: () => void }) {
  const readOnly = prompt.code === "read_only";
  const title = readOnly ? "Your library is read-only" : "You've reached your book limit";
  const message =
    prompt.message ||
    (readOnly
      ? "Your library is read-only. Get Bookload Premium in the Bookload app to edit it again."
      : "You've reached your plan's limit of books.");
  const note = readOnly
    ? "Upgrade in the Bookload app to add, edit and delete books again."
    : prompt.plan === "premium"
      ? "Add room with a Permanent Library Expansion (+15 or +50 slots) in the Bookload app."
      : "Upgrade to Bookload Premium in the Bookload app for up to 100 books.";
  const hasStores = storeLinks().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
      style={{ background: "rgba(27,42,58,0.45)" }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-prompt-title"
        className="w-full max-w-sm rounded-2xl bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-10 rounded-full flex items-center justify-center mb-3" style={{ background: C.orangeT }}>
          {readOnly ? <Lock size={18} style={{ color: C.orange }} /> : <Sparkles size={18} style={{ color: C.orange }} />}
        </div>
        <h3 id="upgrade-prompt-title" className="text-base font-semibold mb-2" style={{ color: C.navy }}>
          {title}
        </h3>
        <p className="text-sm leading-relaxed" style={{ color: C.navy }}>{message}</p>
        <p className="text-sm leading-relaxed mt-2" style={{ color: C.muted }}>{note}</p>
        {hasStores ? (
          <>
            <p className="text-xs font-semibold mt-4 mb-2" style={{ color: C.navy }}>Get the Bookload app</p>
            <StoreLinks />
          </>
        ) : null}
        <div className="flex gap-2 mt-5">
          <Link
            href="/app/profile"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border py-2.5 text-sm font-medium text-center"
            style={{ borderColor: C.tan, color: C.navy }}
          >
            View my plan
          </Link>
          <button
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl py-2.5 text-sm font-semibold text-white"
            style={{ background: C.navy }}
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
