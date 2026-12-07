"use client";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, Loader2 } from "lucide-react";
import { C } from "../../../app/components/theme";
import { useRouter } from "next/navigation";
import { formatPrice, loadPlans, loadSettings, type PublicPlan } from "../../profile/data/profile-repository";
import { StoreLinks } from "../../shared/components/PlanNotices";
import { storeLinks } from "../../shared/plan";
import { getErrorMessage } from "../../shared/types";

// Text from docs/01-pricing.md. Plan rows from GET /api/v1/plans override the
// numbers and feature lists; these are the fallback when the API can't be reached.
export const PLAN_FALLBACK = {
  free: {
    priceCents: 0,
    bookLimit: 5,
    features: [
      "Up to 5 saved books",
      "Saved to your Booklod account (cloud)",
      "Save book-cover images",
      "Track reading progress",
      "Add personal notes and ratings",
      "Share your library using available sharing features",
      "Available on the web and mobile apps",
    ],
  },
  premium: {
    priceCents: 14900,
    bookLimit: 100,
    features: [
      "Up to 100 saved books",
      "Cloud storage and backup",
      "Cross-device synchronization",
      "Save book-cover images",
      "Reading progress and history",
      "Personal notes and ratings",
      "Library sharing and all available reading features",
    ],
  },
  slots_15: { priceCents: 4900, slots: 15 },
  slots_50: { priceCents: 9900, slots: 50 },
} as const;

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "five (5)" for small numbers, as the pricing doc writes them; plain digits otherwise. */
function spelled(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < NUMBER_WORDS.length ? `${NUMBER_WORDS[n]} (${n})` : String(n);
}

function peso(priceCents: number, currency = "PHP"): string {
  return formatPrice({ priceCents, currency });
}

interface PricingCardProps {
  name: string;
  price: string;
  priceNote: string;
  features: string[];
  highlight?: boolean;
  children: ReactNode;
}

export function PricingCard({ name, price, priceNote, features, highlight = false, children }: PricingCardProps) {
  return (
    <div
      className="relative rounded-3xl p-6 sm:p-7 flex flex-col"
      style={{
        background: highlight ? C.navy : "white",
        border: highlight ? "none" : `1px solid ${C.tan}`,
        boxShadow: highlight ? "0 20px 40px -12px rgba(27,42,58,0.35)" : "none",
      }}
    >
      <h2 className="text-lg font-bold" style={{ color: highlight ? "white" : C.navy }}>{name}</h2>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-3xl sm:text-4xl font-bold" style={{ color: highlight ? "white" : C.navy }}>{price}</span>
        <span className="text-sm" style={{ color: highlight ? "#D5DBE0" : C.muted }}>{priceNote}</span>
      </div>

      <ul className="mt-5 space-y-2.5 flex-1">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2 text-sm" style={{ color: highlight ? "white" : C.navy }}>
            <Check size={15} aria-hidden style={{ color: highlight ? C.orange : C.green, marginTop: 2, flexShrink: 0 }} />
            {f}
          </li>
        ))}
      </ul>

      <div className="mt-6">{children}</div>
    </div>
  );
}

export function PricingPage() {
  const router = useRouter();
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [footnote, setFootnote] = useState("");

  useEffect(() => {
    let active = true;
    loadPlans()
      .then((next) => {
        if (!active) return;
        setPlans(next);
        setError("");
      })
      .catch((e: unknown) => active && setError(getErrorMessage(e, "Unable to load current prices.")))
      .finally(() => active && setLoading(false));
    loadSettings()
      .then((next) => active && setFootnote(next.pricing_footnote))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const byId = (id: string) => plans.find((p) => p.id === id);
  const free = byId("free");
  const premium = byId("premium");
  const slots15 = byId("slots_15");
  const slots50 = byId("slots_50");

  const freeLimit = free?.bookLimit ?? PLAN_FALLBACK.free.bookLimit;
  const premiumLimit = premium?.bookLimit ?? PLAN_FALLBACK.premium.bookLimit;
  const freePrice = peso(free?.priceCents ?? PLAN_FALLBACK.free.priceCents, free?.currency);
  const premiumPrice = peso(premium?.priceCents ?? PLAN_FALLBACK.premium.priceCents, premium?.currency);
  const expansions = [
    {
      slots: slots15?.slots ?? PLAN_FALLBACK.slots_15.slots,
      price: peso(slots15?.priceCents ?? PLAN_FALLBACK.slots_15.priceCents, slots15?.currency),
    },
    {
      slots: slots50?.slots ?? PLAN_FALLBACK.slots_50.slots,
      price: peso(slots50?.priceCents ?? PLAN_FALLBACK.slots_50.priceCents, slots50?.currency),
    },
  ];
  const hasStores = storeLinks().length > 0;

  return (
    <div>
      <section className="px-4 sm:px-6 pt-14 sm:pt-20 pb-8 text-center">
        <h1 className="text-3xl sm:text-4xl font-bold" style={{ color: C.navy }}>
          Pricing Details
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed" style={{ color: C.navy }}>
          Start free for three months. When you need more room, get Booklod Premium in the Booklod app.
        </p>
        {loading && (
          <p role="status" className="mt-4 inline-flex items-center gap-2 text-xs" style={{ color: C.muted }}>
            <Loader2 size={14} className="animate-spin" aria-hidden /> Loading current prices…
          </p>
        )}
        {error && (
          <p role="alert" className="mx-auto mt-4 max-w-md text-xs rounded-lg px-3 py-2" style={{ background: "#FDECEC", color: "#B23A3A" }}>
            {error} Showing standard prices.
          </p>
        )}
      </section>

      <section className="px-4 sm:px-6 pb-12">
        <div className="max-w-3xl mx-auto grid grid-cols-1 sm:grid-cols-2 gap-6 items-stretch">
          <PricingCard
            name={free?.name || "Free"}
            price={freePrice}
            priceNote="| 3 months"
            features={free?.features.length ? free.features : [...PLAN_FALLBACK.free.features]}
          >
            <button
              onClick={() => router.push("/signin")}
              className="w-full min-h-[44px] rounded-full py-3 text-sm font-semibold"
              style={{ background: C.navyT, color: C.navy }}
            >
              Get Started Free
            </button>
          </PricingCard>
          <PricingCard
            highlight
            name={premium?.name || "Booklod Premium"}
            price={`${premiumPrice}/year`}
            priceNote="| Annual subscription"
            features={premium?.features.length ? premium.features : [...PLAN_FALLBACK.premium.features]}
          >
            <p className="text-sm font-semibold mb-2" style={{ color: "white" }}>
              {hasStores ? "Get the Booklod app" : "Upgrade in the Booklod app"}
            </p>
            <StoreLinks dark />
          </PricingCard>
        </div>
      </section>

      <section className="px-4 sm:px-6 pb-12">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-xl font-bold mb-4" style={{ color: C.navy }}>Permanent Library Expansion</h2>
          <div className="rounded-2xl bg-white overflow-x-auto" style={{ border: `1px solid ${C.tan}` }}>
            <table className="w-full text-sm text-left">
              <thead>
                <tr style={{ background: C.navyT, color: C.navy }}>
                  <th scope="col" className="px-4 py-3 font-semibold">Additional capacity</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Price</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Payment</th>
                </tr>
              </thead>
              <tbody>
                {expansions.map((row, i) => (
                  <tr key={row.slots} style={{ borderTop: i === 0 ? "none" : `1px solid ${C.tan}`, color: C.navy }}>
                    <td className="px-4 py-3">+{row.slots} permanent book slots</td>
                    <td className="px-4 py-3 font-semibold">{row.price}</td>
                    <td className="px-4 py-3">One-time purchase</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm leading-relaxed mt-4" style={{ color: C.navy }}>
            <strong>Expansion rule:</strong> purchased book slots do not expire and are added to the user&apos;s Premium
            capacity. An active Premium subscription is required to use them. Permanent capacity is not a promise of
            lifetime cloud hosting.
          </p>
        </div>
      </section>

      <section className="px-4 sm:px-6 pb-12">
        <div className="max-w-3xl mx-auto rounded-2xl p-5 sm:p-6" style={{ background: C.greenT }}>
          <h2 className="text-base font-bold mb-3" style={{ color: C.navy }}>At-a-glance entitlement rules</h2>
          <ul className="space-y-2 text-sm leading-relaxed list-disc pl-5" style={{ color: C.navy }}>
            <li>Free access lasts three (3) months and supports up to {spelled(freeLimit)} saved books.</li>
            <li>Premium costs {premiumPrice} per year and includes up to {premiumLimit} books plus cloud backup and synchronization.</li>
            <li>One-time expansions add either {expansions[0].slots} or {expansions[1].slots} permanent book slots.</li>
            <li>
              When Free access or Premium expires, existing data is placed in Read-Only Mode for up to one (1) year,
              subject to the detailed{" "}
              <Link href="/terms" className="underline underline-offset-2">terms</Link> and{" "}
              <Link href="/privacy" className="underline underline-offset-2">privacy policy</Link>.
            </li>
            <li>Read-Only Mode allows viewing but not adding or editing library content.</li>
            <li>Account deletion is separate from subscription expiration and may permanently delete account-linked cloud data.</li>
          </ul>
        </div>
      </section>

      {hasStores && (
        <section className="px-4 sm:px-6 pb-12 text-center">
          <h2 className="text-xl font-bold" style={{ color: C.navy }}>Get the Booklod app</h2>
          <p className="text-sm mt-2" style={{ color: C.muted }}>
            Booklod Premium and expansions are purchased in the app through the App Store or Google Play.
          </p>
          <StoreLinks className="justify-center mt-4" />
        </section>
      )}

      <section className="px-4 sm:px-6 pb-20">
        <div className="max-w-2xl mx-auto text-center">
          <p className="text-xs" style={{ color: C.muted }}>
            {footnote || "Prices shown in Philippine pesos. The App Store or Google Play shows the final price before you buy."}
          </p>
        </div>
      </section>
    </div>
  );
}
