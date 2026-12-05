"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "../../../../features/app/AppShell";
import { BookForm } from "../../../../features/library/components/BookForm";
import { PlanBlockedNotice } from "../../../../features/library/components/PlanBlockedNotice";

export default function NewBookRoute() {
  const router = useRouter();
  const { books, profile, canAddBook, saveBook, requestDeleteBook, showToast } = useApp();
  // Decided once on open, so saving the book that fills the last slot doesn't
  // flash the notice before the redirect. The API checks again on save.
  const [allowed] = useState(canAddBook);
  if (!allowed) {
    return <PlanBlockedNotice profile={profile} bookCount={books.length} onBack={() => router.push("/app/library")} />;
  }
  return (
    <BookForm
      initial={null}
      onCancel={() => router.push("/app/library")}
      onSave={saveBook}
      onDelete={requestDeleteBook}
      existingBooks={books}
      onViewDuplicate={(book) => router.push(`/app/library/${encodeURIComponent(book.id)}`)}
      showToast={showToast}
    />
  );
}
