"use client";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useApp } from "../../../../../features/app/AppShell";
import { BookForm } from "../../../../../features/library/components/BookForm";
import { BookNotFound } from "../../../../../features/library/components/BookNotFound";
import { PlanBlockedNotice } from "../../../../../features/library/components/PlanBlockedNotice";

export default function EditBookRoute() {
  const router = useRouter();
  const lend = useSearchParams().get("lend") === "1";
  const { bookId } = useParams<{ bookId: string }>();
  const { books, profile, saveBook, requestDeleteBook, showToast } = useApp();
  const book = books.find((b) => b.id === decodeURIComponent(bookId));
  if (!book) return <BookNotFound />;
  const base = `/app/library/${encodeURIComponent(book.id)}`;
  if (profile.readOnly) {
    return <PlanBlockedNotice profile={profile} bookCount={books.length} onBack={() => router.push(base)} />;
  }
  return (
    <BookForm
      initial={lend ? { ...book, ownershipStatus: "lent" } : book}
      onCancel={() => router.push(base)}
      onSave={saveBook}
      onDelete={requestDeleteBook}
      existingBooks={books}
      onViewDuplicate={(dup) => router.push(`/app/library/${encodeURIComponent(dup.id)}`)}
      showToast={showToast}
    />
  );
}
