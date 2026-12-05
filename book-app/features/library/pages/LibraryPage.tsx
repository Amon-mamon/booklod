"use client";
import { useState } from "react";
import { Search, SlidersHorizontal, Library as LibraryIcon } from "lucide-react";
import { C } from "../../../app/components/theme";
import { OWNERSHIP, READING } from "../../shared/shared";
import { EmptyState } from "../components/ReadingDigest";
import { BookCard } from "../components/BookCard";
import { ReadOnlyBanner } from "../../shared/components/PlanNotices";
import { atBookLimit } from "../../shared/plan";
import type { BookloadProfile, BookRecord } from "../../shared/types";



// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------
export const OWNERSHIP_FILTERS = ["All", "Have It", "Lent Out", "Given Away", "No Longer Have It"];


export const READING_FILTERS = ["All", "To Read", "Reading", "Done Reading"];

export const FORMAT_FILTERS = ["All", "Physical", "E-book", "Kindle"];


interface LibraryProps {
  books: BookRecord[];
  profile: Pick<BookloadProfile, "plan" | "bookLimit" | "readOnly" | "retentionEndsAt">;
  onOpen: (book: BookRecord) => void;
}

export function Library({ books, profile, onOpen }: LibraryProps) {
  const full = !profile.readOnly && atBookLimit(profile, books.length);
  const [query, setQuery] = useState("");
  const [ownershipFilter, setOwnershipFilter] = useState("All");
  const [readingFilter, setReadingFilter] = useState("All");
  const [formatFilter, setFormatFilter] = useState("All");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtering = readingFilter !== "All" || ownershipFilter !== "All" || formatFilter !== "All";
  const filterRows = [
    { label: "Format", options: FORMAT_FILTERS, value: formatFilter, onChange: setFormatFilter, color: C.orange },
    { label: "Reading status", options: READING_FILTERS, value: readingFilter, onChange: setReadingFilter, color: C.navy },
    { label: "Ownership", options: OWNERSHIP_FILTERS, value: ownershipFilter, onChange: setOwnershipFilter, color: C.green },
  ];

  const filtered = books.filter((b) => {
    const matchesQuery =
      !query ||
      b.title.toLowerCase().includes(query.toLowerCase()) ||
      (b.author || "").toLowerCase().includes(query.toLowerCase());
    const matchesOwnership =
      ownershipFilter === "All" ||
      (b.format === "Physical" &&
        !!b.ownershipStatus &&
        OWNERSHIP[b.ownershipStatus]?.label === ownershipFilter);
    const matchesReading =
      readingFilter === "All" ||
      READING[b.readingStatus || "toread"]?.label === readingFilter;
    const matchesFormat = formatFilter === "All" || (b.format || "Physical") === formatFilter;
    return matchesQuery && matchesOwnership && matchesReading && matchesFormat;
  });

  return (
    <div className="max-w-xl mx-auto pb-6">
      {profile.readOnly && <ReadOnlyBanner retentionEndsAt={profile.retentionEndsAt} className="mb-3" />}
      <p className="text-xs mb-2 flex items-center gap-2" style={{ color: C.muted }}>
        <span>
          <span className="font-semibold" style={{ color: C.navy }}>{books.length}</span>
          {typeof profile.bookLimit === "number" ? ` / ${profile.bookLimit}` : ""} books
        </span>
        {full && (
          <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: C.orangeT, color: C.navy }}>
            {profile.plan === "premium" ? "Library full. Add slots in the Bookload app" : "Library full. Upgrade in the Bookload app"}
          </span>
        )}
      </p>
      <div className="flex gap-2 mb-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-3" style={{ color: "#9A958D" }} />
          <input
            className="w-full rounded-xl pl-9 pr-3 py-2.5 text-sm outline-none bg-white"
            style={{ border: `1px solid ${C.tan}`, color: C.navy }}
            placeholder="Search your library..."
            aria-label="Search your library"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button
          onClick={() => setFiltersOpen((open) => !open)}
          aria-label={filtering ? "Filters (active)" : "Filters"}
          aria-expanded={filtersOpen}
          aria-controls="library-filters"
          title="Filters"
          className="relative w-11 shrink-0 rounded-xl flex items-center justify-center transition"
          style={{
            background: filtersOpen ? C.navy : "white",
            color: filtersOpen ? "white" : C.navy,
            border: `1px solid ${filtersOpen ? C.navy : C.tan}`,
          }}
        >
          <SlidersHorizontal
            size={18}
            className="transition-transform duration-500 ease-[cubic-bezier(.34,1.56,.64,1)] motion-reduce:transition-none"
            style={{ transform: filtersOpen ? "rotate(180deg)" : "none" }}
          />
          {filtering && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full border border-white" style={{ background: C.orange }} />
          )}
        </button>
      </div>

      {/* The panel slides open (grid row 0fr -> 1fr) while each chip pops in, staggered by row and position.
          inert keeps the hidden chips out of the tab order. */}
      <div
        id="library-filters"
        inert={!filtersOpen}
        className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${filtersOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden">
          <div className="pb-3">
            {filterRows.map((row, r) => (
              <div key={row.label} role="group" aria-label={row.label} className="flex gap-1.5 overflow-x-auto py-1 -mx-1 px-1">
                {row.options.map((f, i) => {
                  const active = row.value === f;
                  return (
                    <button
                      key={f}
                      onClick={() => row.onChange(f)}
                      aria-pressed={active}
                      className={`flex-shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-[opacity,translate,scale] duration-[450ms] ease-[cubic-bezier(.34,1.56,.64,1)] motion-reduce:transition-none ${
                        filtersOpen ? "opacity-100 translate-x-0 translate-y-0 scale-100" : "opacity-0 translate-x-8 -translate-y-2 scale-50"
                      }`}
                      style={{
                        transitionDelay: `${filtersOpen ? r * 90 + i * 45 : (filterRows.length - 1 - r) * 30}ms`,
                        background: active ? row.color : "white",
                        color: active ? "white" : C.navy,
                        border: `1px solid ${active ? row.color : C.tan}`,
                      }}
                    >
                      {f}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        books.length === 0 ? (
          <EmptyState
            icon={LibraryIcon}
            title="Your shelf is empty"
            subtitle={profile.readOnly ? "Your library is read-only, so books can't be added." : "Tap + to log the first one."}
          />
        ) : (
          <EmptyState icon={Search} title="No books match" subtitle="Try a different search or filter." />
        )
      ) : (
        <div className="space-y-2.5">
          {filtered.map((b) => (
            <BookCard key={b.id} book={b} onClick={() => onOpen(b)} />
          ))}
        </div>
      )}
    </div>
  );
}
