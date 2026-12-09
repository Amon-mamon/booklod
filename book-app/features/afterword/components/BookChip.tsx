"use client";
import type { ReactNode } from "react";
import { Book } from "lucide-react";
import { C } from "../../../app/components/theme";
import type { AfterwordBook } from "../../shared/types";
import { coverUrl } from "../utils";

/** The book a post is about: cover (if any), title and author. */
export function BookChip({ book, right, outlined }: { book: AfterwordBook; right?: ReactNode; outlined?: boolean }) {
  const src = coverUrl(book.coverId, "M");
  return (
    <div
      className="flex items-center gap-3 rounded-xl p-2.5"
      style={{ background: outlined ? "white" : C.cream, border: outlined ? `1px solid ${C.tan}` : undefined }}
    >
      <div className="shrink-0 rounded-md overflow-hidden flex items-center justify-center" style={{ width: 44, height: 62, background: C.tan }}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <Book size={18} style={{ color: C.muted }} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-snug line-clamp-2" style={{ color: C.navy }}>{book.title}</p>
        {book.author && <p className="text-xs mt-0.5 truncate" style={{ color: C.muted }}>{book.author}</p>}
      </div>
      {right}
    </div>
  );
}
