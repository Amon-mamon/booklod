import type { BookRecord } from "../../../features/shared/types";
import { MONTH_LABELS } from "./digest";

// "Your Year in Books": numbers for the five slides. Everything comes from dates and
// fields the user recorded. Streaks and genres aren't recorded, so they're never shown.

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export interface RecapBook {
  id: string;
  title: string;
  author: string;
  coverUrl: string;
}

export type MilestoneIcon = "trophy" | "calendar" | "pages" | "author" | "book" | "start";
export interface Milestone {
  icon: MilestoneIcon;
  label: string;
  value: string;
}

export interface Recap {
  year: number;
  /** YYYY-MM-DD in the user's time zone, both included. */
  start: string;
  end: string;
  totals: { finished: number; reading: number; toRead: number; lentOut: number };
  /** January up to the current month. `started` = books whose start date is in that month. */
  months: Array<{ month: number; label: string; finished: number; started: number }>;
  /** Month numbers (1-12). Two when they tie, empty when there isn't enough to compare. */
  busiestMonths: number[];
  /** Oldest first. */
  finished: RecapBook[];
  milestones: Milestone[];
}

/** YYYY-MM-DD of a moment, in the user's time zone. */
export function localDate(moment: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(moment);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const monthOf = (date: string) => Number(date.slice(5, 7));
export const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
const pages = (book: BookRecord) => Math.max(0, Math.floor(Number(book.pageCount) || 0));

function findBusiestMonths(months: Recap["months"]): number[] {
  const activity = months.reduce((sum, m) => sum + m.finished + m.started, 0);
  // One event is not a "busiest" month.
  if (activity < 2) return [];
  const score = (m: Recap["months"][number]) => m.finished * 1000 + m.started;
  const best = Math.max(...months.map(score));
  const top = months.filter((m) => score(m) === best).map((m) => m.month);
  return top.length <= 2 ? top : [];
}

function buildMilestones(finished: BookRecord[], started: number, busiestMonths: number[]): Milestone[] {
  const list: Milestone[] = [];
  if (finished.length > 0) list.push({ icon: "trophy", label: "Finished", value: plural(finished.length, "book") });
  if (busiestMonths.length > 0) {
    list.push({
      icon: "calendar",
      label: busiestMonths.length === 1 ? "Busiest month" : "Busiest months",
      value: monthList(busiestMonths),
    });
  }

  // Only when every finished book has a page count; otherwise the total would be wrong.
  if (finished.length > 0 && finished.every((b) => pages(b) > 0)) {
    list.push({ icon: "pages", label: "Pages in finished books", value: plural(finished.reduce((sum, b) => sum + pages(b), 0), "page") });
  }

  const byAuthor = new Map<string, { name: string; count: number }>();
  for (const book of finished) {
    const name = (book.author || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    byAuthor.set(key, { name, count: (byAuthor.get(key)?.count ?? 0) + 1 });
  }
  const authors = [...byAuthor.values()].sort((a, b) => b.count - a.count);
  if (authors.length > 0 && authors[0].count >= 2 && authors[0].count > (authors[1]?.count ?? 0)) {
    list.push({ icon: "author", label: `Most read author (${authors[0].count} books)`, value: authors[0].name });
  }

  if (finished.length >= 2 && finished.every((b) => pages(b) > 0)) {
    const longest = finished.reduce((a, b) => (pages(b) > pages(a) ? b : a));
    list.push({ icon: "book", label: `Longest book (${plural(pages(longest), "page")})`, value: longest.title });
  }
  if (started > 0) list.push({ icon: "start", label: "Started", value: plural(started, "book") });
  return list.slice(0, 4);
}

export const monthList = (months: number[]) => months.map((m) => MONTH_NAMES[m - 1]).join(" & ");

/**
 * The period runs from January 1 to today for everyone, so new users can include books
 * they finished before they joined, and subscribing never resets anything.
 * What happened is counted by its date, not by the book's status today.
 */
export function buildRecap(books: BookRecord[], timeZone: string, now = new Date()): Recap {
  const end = localDate(now, timeZone);
  const year = Number(end.slice(0, 4));
  const start = `${year}-01-01`;
  const inPeriod = (date: string | undefined): date is string =>
    Boolean(date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= start && date <= end);

  const finished = books
    .filter((b) => inPeriod(b.endDate))
    .sort((a, b) => (a.endDate ?? "").localeCompare(b.endDate ?? ""));
  const started = books.filter((b) => inPeriod(b.startDate));

  const months = MONTH_LABELS.slice(0, monthOf(end)).map((label, i) => ({
    month: i + 1,
    label,
    finished: finished.filter((b) => monthOf(b.endDate ?? "") === i + 1).length,
    started: started.filter((b) => monthOf(b.startDate ?? "") === i + 1).length,
  }));
  const busiestMonths = months.length > 1 ? findBusiestMonths(months) : [];

  return {
    year,
    start,
    end,
    totals: {
      finished: finished.length,
      reading: books.filter((b) => b.readingStatus === "reading").length,
      toRead: books.filter((b) => b.readingStatus === "toread").length,
      lentOut: books.filter((b) => b.format === "Physical" && b.ownershipStatus === "lent").length,
    },
    months,
    busiestMonths,
    finished: finished.map((b) => ({ id: b.id, title: b.title, author: b.author || "", coverUrl: b.coverUrl || "" })),
    milestones: buildMilestones(finished, started.length, busiestMonths),
  };
}

function formatDate(date: string, withYear: boolean) {
  const label = `${MONTH_LABELS[monthOf(date) - 1]} ${Number(date.slice(8, 10))}`;
  return withYear ? `${label}, ${date.slice(0, 4)}` : label;
}

export const periodLabel = (recap: Pick<Recap, "start" | "end">) =>
  recap.start === recap.end ? formatDate(recap.end, true) : `${formatDate(recap.start, false)} – ${formatDate(recap.end, true)}`;

export function busiestSentence(recap: Recap): string {
  if (recap.busiestMonths.length === 0) return "";
  return recap.busiestMonths.length === 1 ? "Your busiest reading month was" : "Your busiest reading months were";
}

/** Titles and text descriptions, so people who can't see the images get the same content. */
export function describeSlides(recap: Recap): Array<{ index: number; title: string; alt: string }> {
  const { totals } = recap;
  const busiest = busiestSentence(recap);
  const slides = [
    { title: `Your ${recap.year} Year in Books`, alt: `Your reading journey so far. ${periodLabel(recap)}.` },
    {
      title: "Your Reading Numbers",
      alt: `Finished ${totals.finished}, reading ${totals.reading}, to read ${totals.toRead}, lent out ${totals.lentOut}.`,
    },
    {
      title: "Your Reading Timeline",
      alt: [
        busiest && `${busiest} ${monthList(recap.busiestMonths)}.`,
        `${recap.months.map((m) => `${m.label}: ${m.finished} finished, ${m.started} started`).join("; ")}.`,
      ].filter(Boolean).join(" "),
    },
    {
      title: "Books You Finished",
      alt: recap.finished.length
        ? `${plural(recap.finished.length, "book")} finished: ${recap.finished.map((b) => b.title).join(", ")}.`
        : "No finished books in this period yet.",
    },
    {
      title: "Your Reading Milestones",
      alt: recap.milestones.length ? `${recap.milestones.map((m) => `${m.label}: ${m.value}`).join(". ")}.` : "No milestones yet.",
    },
  ];
  return slides.map((slide, i) => ({ index: i + 1, ...slide }));
}
