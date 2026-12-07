"use client";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { C } from "../../../app/components/theme";
import { Pill } from "../../../app/components/ui/Pill";
import { ReadOnlyBanner, StoreLinks } from "../../shared/components/PlanNotices";
import { accessLine, extraSlotsNote } from "../../shared/plan";
import type { BooklodProfile } from "../../shared/types";

/**
 * Plan, limit usage and renewal/expiry. The upgrade button opens
 * /app/premium, where web payment will start once it's built.
 */
export function PlanCard({ profile, bookCount }: { profile: BooklodProfile; bookCount: number }) {
  const isPremium = profile.plan === "premium";
  const name = profile.planName || (isPremium ? "Booklod Premium" : "Free");
  const status = profile.readOnly
    ? { label: "Read-only", color: C.orangeT, text: C.navy }
    : profile.planStatus === "canceled"
      ? { label: "Won't renew", color: C.navyT, text: C.navy }
      : { label: "Active", color: C.greenT, text: C.navy };
  const slotsNote = extraSlotsNote(profile);
  const premiumActive = isPremium && !profile.readOnly;
  const managedByStore = premiumActive && profile.billingSource === "payment";

  return (
    <div className="rounded-2xl bg-white overflow-hidden mb-5" style={{ border: `1px solid ${C.tan}` }}>
      <div className="px-4 py-3.5" style={{ borderBottom: `1px solid ${C.tan}` }}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold" style={{ color: C.navy }}>{name}</p>
          <Pill color={status.color} textColor={status.text}>{status.label}</Pill>
        </div>
        <p className="text-sm mt-2" style={{ color: C.navy }}>
          <span className="font-semibold">{bookCount}</span>
          {typeof profile.bookLimit === "number" ? ` / ${profile.bookLimit}` : ""} books
        </p>
        {slotsNote && <p className="text-xs mt-0.5" style={{ color: C.muted }}>{slotsNote}</p>}
        <p className="text-xs mt-1" style={{ color: C.muted }}>{accessLine(profile)}</p>
      </div>

      {profile.readOnly && (
        <div className="px-4 pt-3.5">
          <ReadOnlyBanner retentionEndsAt={profile.retentionEndsAt} />
        </div>
      )}

      <div className="px-4 py-3.5">
        {premiumActive ? (
          <>
            <p className="text-xs leading-relaxed" style={{ color: C.navy }}>
              {managedByStore
                ? "Manage your subscription in the App Store or Google Play."
                : "Your Premium access is managed by Booklod."}
            </p>
            <p className="text-xs leading-relaxed mt-1" style={{ color: C.muted }}>
              Need more room? Add +15 or +50 permanent slots in the Booklod app.
            </p>
          </>
        ) : (
          <>
            <p className="text-sm leading-relaxed" style={{ color: C.navy }}>
              Get up to 100 books, cloud backup and sync across devices.
            </p>
            <Link
              href="/app/premium"
              className="mt-3 flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold text-white"
              style={{ background: C.orange }}
            >
              <Sparkles size={16} aria-hidden /> Upgrade to Premium
            </Link>
          </>
        )}
        {premiumActive && <StoreLinks className="mt-3" />}
      </div>
    </div>
  );
}
