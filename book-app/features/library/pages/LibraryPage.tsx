"use client";
import { useState } from "react";
import { Search, SlidersHorizontal, ChevronDown, Library as LibraryIcon } from "lucide-react";
import { C } from "../../../app/components/theme";
import { displayFormat, OWNERSHIP, READING } from "../../shared/shared";
import { EmptyState } from "../components/ReadingDigest";
import { BookCard } from "../components/BookCard";
import { ReadOnlyBanner } from "../../shared/components/PlanNotices";
import { atBookLimit } from "../../shared/plan";
import type { BooklodProfile, BookRecord } from "../../shared/types";



// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------
export const OWNERSHIP_FILTERS = ["All", "Have It", "Lent Out", "Given Away", "No Longer Have It"];


export const READING_FILTERS = ["All", "To Read", "Reading", "Done Reading"];

export const FORMAT_FILTERS = ["All", "Physical", "E-book"];


interface LibraryProps {
  books: BookRecord[];
  profile: Pick<BooklodProfile, "plan" | "bookLimit" | "readOnly" | "retentionEndsAt">;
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
  const activeCount = [readingFilter, ownershipFilter, formatFilter].filter((v) => v !== "All").length;
  const clearFilters = () => {
    setFormatFilter("All");
    setReadingFilter("All");
    setOwnershipFilter("All");
  };
  // Ownership only exists on physical books, so picking E-book resets and locks it.
  const changeFormat = (value: string) => {
    setFormatFilter(value);
    if (value === "E-book") setOwnershipFilter("All");
  };
  const filterRows: {
    label: string;
    allLabel: string;
    options: string[];
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
  }[] = [
    { label: "Format", allLabel: "All formats", options: FORMAT_FILTERS, value: formatFilter, onChange: changeFormat },
    { label: "Status", allLabel: "Any status", options: READING_FILTERS, value: readingFilter, onChange: setReadingFilter },
    {
      label: "Ownership",
      allLabel: "Any",
      options: OWNERSHIP_FILTERS,
      value: ownershipFilter,
      onChange: setOwnershipFilter,
      disabled: formatFilter === "E-book",
    },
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
    const matchesFormat = formatFilter === "All" || (displayFormat(b.format) || "Physical") === formatFilter;
    return matchesQuery && matchesOwnership && matchesReading && matchesFormat;
  });

  return (
    <div className="max-w-xl mx-auto pb-6">
      {profile.readOnly && (
        <ReadOnlyBanner
          retentionEndsAt={profile.retentionEndsAt}
          className="mb-3"
        />
      )}
      <p
        className="text-xs mb-2 flex items-center gap-2"
        style={{ color: C.muted }}
      >
        <span>
          <span className="font-semibold" style={{ color: C.navy }}>
            {books.length}
          </span>
          {typeof profile.bookLimit === "number"
            ? ` / ${profile.bookLimit}`
            : ""}{" "}
          books
        </span>
        {full && (
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
            style={{ background: C.orangeT, color: C.navy }}
          >
            {profile.plan === "premium"
              ? "Library full. Add slots in the Booklod app"
              : "Library full. Upgrade in the Booklod app"}
          </span>
        )}
      </p>
      <div className="flex gap-2 mb-3">
        <div className="relative flex-1">
          <Search
            size={16}
            className="absolute left-3 top-3"
            style={{ color: "#9A958D" }}
          />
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
          aria-label={filtering ? `Filters, ${activeCount} active` : "Filters"}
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
          <SlidersHorizontal size={18} />
          {filtering && (
            <span
              aria-hidden
              className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full border-2 border-white text-[10px] font-bold leading-[14px] text-center text-white"
              style={{ background: C.orange }}
            >
              {activeCount}
            </span>
          )}
        </button>
      </div>

      {/* One panel, one motion: the card slides open (grid rows 0fr -> 1fr). inert keeps closed controls out of the tab order. */}
      <div
        id="library-filters"
        inert={!filtersOpen}
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${filtersOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
      >
        <div className="overflow-hidden">
          <div className="mb-3 rounded-2xl p-3">
            <div className="mb-2 flex items-center justify-between">
              <span
                className="text-xs font-semibold uppercase tracking-wide"
                style={{ color: C.muted }}
              >
                Filter by
              </span>
              {filtering && (
                <button
                  onClick={clearFilters}
                  className="-my-2 -mr-2 px-2 py-2 text-xs font-semibold underline-offset-2 hover:underline"
                  style={{ color: C.orange }}
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
              {filterRows.map((row) => {
                const active = row.value !== "All";
                const disabled = row.disabled ?? false;
                return (
                  <label key={row.label} className="block min-w-0">
                    <span
                      className="mb-1 block text-xs font-medium"
                      style={{ color: C.navy }}
                    >
                      {row.label}
                    </span>
                    <span className="relative block">
                      <select
                        value={row.value}
                        disabled={disabled}
                        onChange={(e) => row.onChange(e.target.value)}
                        className="h-11 w-full cursor-pointer appearance-none truncate rounded-xl pl-3 pr-8 text-sm outline-none transition-colors focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50"
                        style={{
                          background: active ? C.navyT : "white",
                          color: C.navy,
                          fontWeight: active ? 600 : 400,
                          border: `1px solid ${active ? C.navy : C.tan}`,
                        }}
                      >
                        {row.options.map((f) => (
                          <option key={f} value={f}>
                            {f === "All" ? row.allLabel : f}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={16}
                        aria-hidden
                        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                        style={{ color: C.muted }}
                      />
                    </span>
                  </label>
                );
              })}
            </div>
            {formatFilter === "E-book" && (
              <p className="mt-2 text-xs" style={{ color: C.muted }}>
                Ownership applies to physical books only.
              </p>
            )}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        books.length === 0 ? (
          <EmptyState
            icon={LibraryIcon}
            title="Your shelf is empty"
            subtitle={
              profile.readOnly
                ? "Your library is read-only, so books can't be added."
                : "Tap + to log the first one."
            }
          />
        ) : (
          <div>
            <EmptyState
              icon={Search}
              title="No books match"
              subtitle="Try a different search or filter."
            />
            {filtering && (
              <div className="-mt-2 flex justify-center">
                <button
                  onClick={clearFilters}
                  className="rounded-xl px-4 py-2.5 text-sm font-semibold"
                  style={{
                    color: C.navy,
                    border: `1px solid ${C.tan}`,
                    background: "white",
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>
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
