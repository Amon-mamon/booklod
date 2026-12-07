"use client";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { C } from "../../app/components/theme";
import type { ToastMessage } from "../shared/types";

// Parts shared by the admin tabs.
export type Toast = (message: string, type?: ToastMessage["type"]) => void;

export const PAGE_SIZE = 25;

export function Card({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-white p-4 mb-4" style={{ border: `1px solid ${C.tan}` }}>
      {children}
    </div>
  );
}

export function GhostButton({ children, danger, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return (
    <button
      {...props}
      className="rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
      style={{ background: danger ? "#FDECEC" : C.navyT, color: danger ? "#B23A3A" : C.navy }}
    >
      {children}
    </button>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="text-xs rounded-lg px-3 py-2 mb-3" style={{ background: "#FDECEC", color: "#B23A3A" }}>
      {message}{" "}
      {onRetry && (
        <button onClick={onRetry} className="underline font-semibold">
          Retry
        </button>
      )}
    </div>
  );
}

/** Prev / Next for a list loaded PAGE_SIZE at a time. Hidden when one page is enough. */
export function Pager({ offset, total, onChange }: { offset: number; total: number; onChange: (offset: number) => void }) {
  if (total <= PAGE_SIZE) return null;
  return (
    <div className="flex items-center justify-between mt-3 text-xs" style={{ color: C.muted }}>
      <GhostButton disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - PAGE_SIZE))}>
        <ChevronLeft size={13} /> Prev
      </GhostButton>
      <span>
        {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
      </span>
      <GhostButton disabled={offset + PAGE_SIZE >= total} onClick={() => onChange(offset + PAGE_SIZE)}>
        Next <ChevronRight size={13} />
      </GhostButton>
    </div>
  );
}
