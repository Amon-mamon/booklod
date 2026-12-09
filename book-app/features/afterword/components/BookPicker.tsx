"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Search, X } from "lucide-react";
import { C } from "../../../app/components/theme";
import { inputClass, inputStyle } from "../../../app/components/ui/formStyles";
import type { AfterwordBook } from "../../shared/types";
import { afterwordApi } from "../data/afterword-api";
import { BookChip } from "./BookChip";

const MIN_CHARS = 2;
const DEBOUNCE_MS = 400;
type SearchState = "idle" | "searching" | "results" | "empty" | "error";

/**
 * "Select a book" field: debounced Open Library search (title or author) via
 * the Booklod API. Results show only title and author; one book can be picked.
 */
export function BookPicker({ value, onChange }: { value: AfterwordBook | null; onChange: (book: AfterwordBook | null) => void }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>("idle");
  const [results, setResults] = useState<AfterwordBook[]>([]);
  const [error, setError] = useState("");
  const q = query.trim();
  const active = q.length >= MIN_CHARS;

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setState("searching");
      try {
        const { results: found } = await afterwordApi.searchWorks(q, controller.signal);
        setResults(found);
        setState(found.length ? "results" : "empty");
      } catch (e) {
        if (controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : "Couldn't search for books right now.");
        setState("error");
      }
    }, DEBOUNCE_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [q, active]);

  const shown: SearchState = active ? state : "idle";

  return (
    <div>
      <label htmlFor="afterword-book-search" className="mb-1.5 block text-sm font-medium" style={{ color: C.navy }}>
        Select a book <span style={{ color: C.orange }}>*</span>
      </label>
      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.muted }} />
        <input
          id="afterword-book-search"
          type="search"
          autoComplete="off"
          className={`${inputClass} pl-9 pr-9`}
          style={inputStyle}
          placeholder="Search book title or author..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2">
          {shown === "searching" ? (
            <Loader2 size={16} className="animate-spin" style={{ color: C.green }} />
          ) : query ? (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="flex" style={{ color: C.muted }}>
              <X size={16} />
            </button>
          ) : null}
        </span>
      </div>

      {shown === "results" && (
        <ul role="listbox" aria-label="Matching books" className="mt-2 rounded-xl border bg-white overflow-hidden" style={{ borderColor: C.tan }}>
          {results.map((book, index) => {
            const selected = value?.key === book.key;
            return (
              <li key={book.key} role="option" aria-selected={selected} style={{ borderTop: index ? `1px solid ${C.tan}` : undefined }}>
                <button
                  type="button"
                  onClick={() => onChange(selected ? null : book)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-black/[0.03]"
                  style={{ background: selected ? C.greenT : undefined }}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium truncate" style={{ color: C.navy }}>{book.title}</span>
                    {book.author && <span className="block text-xs truncate" style={{ color: C.muted }}>{book.author}</span>}
                  </span>
                  {selected && <CheckCircle2 size={18} style={{ color: C.green }} />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {shown === "empty" && (
        <p className="text-xs mt-2" style={{ color: C.muted }}>No books found for “{q}”. Try another title or author.</p>
      )}
      {shown === "error" && <p className="text-xs mt-2 text-red-500">{error}</p>}
      {!active && q.length > 0 && <p className="text-xs mt-2" style={{ color: "#9A958D" }}>Keep typing to search…</p>}

      {value && (
        <div className="mt-3">
          <BookChip
            book={value}
            outlined
            right={
              <button type="button" onClick={() => onChange(null)} aria-label="Remove selected book" className="p-1" style={{ color: C.muted }}>
                <X size={18} />
              </button>
            }
          />
        </div>
      )}
    </div>
  );
}
