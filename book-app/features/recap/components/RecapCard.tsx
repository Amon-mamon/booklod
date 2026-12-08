import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { C } from "../../../app/components/theme";

/** Entry point to the recap, at the top of the Digest. */
export function RecapCard() {
  return (
    <section aria-labelledby="recap-card-title" className="rounded-2xl p-5 mb-6" style={{ background: C.navy }}>
      <h3 id="recap-card-title" className="text-lg font-semibold" style={{ color: C.cream }}>
        Your Year in Books
      </h3>
      <p className="text-sm mt-0.5 mb-4" style={{ color: C.tan }}>
        Your reading journey so far.
      </p>
      <Link
        href="/app/digest/recap"
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-5 text-sm font-semibold text-white"
        style={{ background: C.orange }}
      >
        View My Recap <ArrowRight size={16} aria-hidden />
      </Link>
    </section>
  );
}
