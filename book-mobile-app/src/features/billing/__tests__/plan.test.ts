import { ApiRequestError } from "@/api/client";
import { isPurchaseCancelled } from "@/lib/purchases";
import type { BooklodProfile } from "@/types/booklod";
import { daysUntil, isPremiumActive, planTimingLine, upgradeReason } from "../plan";

// babel-jest hoists this above the imports.
jest.mock("@/lib/supabase", () => ({ supabase: { auth: { getSession: jest.fn() } } }));

const NOW = Date.parse("2026-12-05T00:00:00Z");

function profile(overrides: Partial<BooklodProfile>): BooklodProfile {
  return {
    name: "",
    email: "",
    provider: "email",
    avatarInitial: "R",
    photoUrl: "",
    notifications: { readingReminders: false, bookUpdates: false, productUpdates: false },
    shareEnabled: false,
    shareCode: "",
    namePromptDone: false,
    plan: "free",
    planName: "Free",
    canShare: true,
    bookLimit: 5,
    baseLimit: 5,
    extraSlots: 0,
    planStatus: "active",
    readOnly: false,
    accessEndsAt: "2026-12-15T00:00:00Z",
    retentionEndsAt: null,
    willRenew: false,
    billingSource: "default",
    ...overrides,
  };
}

describe("upgradeReason", () => {
  it("maps the plan error codes", () => {
    expect(upgradeReason(new ApiRequestError(403, "read_only", "x"))).toBe("read_only");
    expect(upgradeReason(new ApiRequestError(403, "book_limit_reached", "x"))).toBe("book_limit_reached");
  });
  it("ignores other errors", () => {
    expect(upgradeReason(new ApiRequestError(403, "forbidden", "x"))).toBeNull();
    expect(upgradeReason(new Error("read_only"))).toBeNull();
  });
});

describe("plan helpers", () => {
  it("counts free days left", () => {
    expect(daysUntil("2026-12-15T00:00:00Z", NOW)).toBe(10);
    expect(daysUntil("2026-12-01T00:00:00Z", NOW)).toBe(0);
    expect(daysUntil(null, NOW)).toBe(0);
    expect(planTimingLine(profile({}), NOW)).toMatch(/^10 days of Free access left/);
  });

  it("describes renewal and cancellation", () => {
    const premium = profile({ plan: "premium", planName: "Booklod Premium", willRenew: true, accessEndsAt: "2027-12-05T00:00:00Z" });
    expect(isPremiumActive(premium)).toBe(true);
    expect(planTimingLine(premium, NOW)).toMatch(/^Renews on /);
    expect(planTimingLine({ ...premium, planStatus: "canceled", willRenew: false }, NOW)).toMatch(/^Won't renew/);
  });

  it("treats an expired premium account as not active", () => {
    expect(isPremiumActive(profile({ plan: "premium", readOnly: true, planStatus: "expired" }))).toBe(false);
  });
});

describe("isPurchaseCancelled", () => {
  it("recognizes a user-cancelled store sheet", () => {
    expect(isPurchaseCancelled({ code: "1" })).toBe(true);
    expect(isPurchaseCancelled({ userCancelled: true })).toBe(true);
    expect(isPurchaseCancelled({ code: "2", userCancelled: false })).toBe(false);
    expect(isPurchaseCancelled(null)).toBe(false);
  });
});
