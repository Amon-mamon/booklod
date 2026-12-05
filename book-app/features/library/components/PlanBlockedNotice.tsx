"use client";
import { ArrowLeft } from "lucide-react";
import { C } from "../../../app/components/theme";
import { ReadOnlyBanner, StoreLinks } from "../../shared/components/PlanNotices";
import type { BookloadProfile } from "../../shared/types";

/** Shown instead of the add/edit form when the plan doesn't allow the change. */
export function PlanBlockedNotice({
  profile,
  bookCount,
  onBack,
}: {
  profile: BookloadProfile;
  bookCount: number;
  onBack: () => void;
}) {
  return (
    <div className="max-w-xl mx-auto pb-10">
      <button
        onClick={onBack}
        aria-label="Back"
        className="w-11 h-11 -ml-2 mb-3 rounded-full flex items-center justify-center hover:bg-black/5 transition"
        style={{ color: C.navy }}
      >
        <ArrowLeft size={20} />
      </button>
      {profile.readOnly ? (
        <ReadOnlyBanner retentionEndsAt={profile.retentionEndsAt} />
      ) : (
        <div role="status" className="rounded-2xl px-4 py-3.5" style={{ background: C.orangeT, border: `1px solid ${C.tan}` }}>
          <p className="text-sm font-semibold" style={{ color: C.navy }}>
            You&apos;ve reached your book limit ({bookCount} / {profile.bookLimit})
          </p>
          <p className="text-xs mt-1 leading-relaxed" style={{ color: C.navy }}>
            {profile.plan === "premium"
              ? "Add room with a Permanent Library Expansion (+15 or +50 slots) in the Bookload app. You can still edit or delete the books you have."
              : "Upgrade to Bookload Premium in the Bookload app for up to 100 books. You can still edit or delete the books you have."}
          </p>
        </div>
      )}
      <StoreLinks className="mt-4" />
    </div>
  );
}
