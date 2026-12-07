"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { C } from "../../../app/components/theme";
import { PLAN_FALLBACK, PricingCard } from "../../marketing/pages/PricingPage";
import { StoreLinks } from "../../shared/components/PlanNotices";
import { accessLine, storeLinks } from "../../shared/plan";
import type { BooklodProfile } from "../../shared/types";
import { formatPrice, loadPlans, type PublicPlan } from "../data/profile-repository";

/** What Premium costs and includes. Web payment will start from here once it's built. */
export function PremiumPage({ profile }: { profile: BooklodProfile }) {
  const [premium, setPremium] = useState<PublicPlan | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    loadPlans()
      .then((plans) => active && setPremium(plans.find((plan) => plan.id === "premium") ?? null))
      .catch(() => undefined) // the standard price below is still right
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const hasPremium = profile.plan === "premium" && !profile.readOnly;
  const price = formatPrice({
    priceCents: premium?.priceCents ?? PLAN_FALLBACK.premium.priceCents,
    currency: premium?.currency ?? "PHP",
  });

  return (
    <div className="max-w-xl mx-auto pb-6">
      <Link href="/app/profile" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium" style={{ color: C.navy }}>
        <ArrowLeft size={16} aria-hidden /> Back to profile
      </Link>
      <h2 className="text-xl font-semibold mt-1 mb-5" style={{ color: C.navy }}>
        {hasPremium ? "Your Premium plan" : "Upgrade to Premium"}
      </h2>
      {loading ? (
        <p role="status" className="flex items-center justify-center gap-2 py-16 text-sm" style={{ color: C.muted }}>
          <Loader2 size={16} className="animate-spin" aria-hidden /> Loading…
        </p>
      ) : (
        <PricingCard
          highlight
          name={premium?.name || "Booklod Premium"}
          price={`${price}/year`}
          priceNote="| Annual subscription"
          features={premium?.features.length ? premium.features : [...PLAN_FALLBACK.premium.features]}
        >
          {hasPremium ? (
            <p className="text-sm" style={{ color: "white" }}>You already have Premium. {accessLine(profile)}</p>
          ) : storeLinks().length > 0 ? (
            <>
              <p className="text-sm font-semibold mb-2" style={{ color: "white" }}>Get Premium in the Booklod app</p>
              <StoreLinks dark />
            </>
          ) : (
            <>
              <button
                type="button"
                disabled
                className="w-full min-h-[44px] rounded-full py-3 text-sm font-semibold"
                style={{ background: C.navyT, color: C.navy }}
              >
                Payment coming soon
              </button>
              <p className="text-xs leading-relaxed mt-3 text-center" style={{ color: "#D5DBE0" }}>
                You can&apos;t buy Premium just yet. You haven&apos;t been charged, and your current plan stays the same.
              </p>
            </>
          )}
        </PricingCard>
      )}
    </div>
  );
}
