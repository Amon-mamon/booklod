import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BookRecord } from "../../../features/shared/types";
import { buildDigest } from "../services/digest";
import { ApiError, fromDatabaseError } from "../http";
import { addBookOp, assertCanWrite, deleteBookOp, mutateLibrary, replaceBookOp } from "../services/library";
import { toPlan } from "../services/profile";
import { writeSubscription } from "../services/admin";
import { recordablePurchases } from "../services/billing";
import { baseProductId, mapSubscriber, type BillingProducts } from "../services/revenuecat";
import { toEditions } from "../services/openlibrary";

const books: BookRecord[] = [
  { id: "a", title: "Done Jan", readingStatus: "done", endDate: "2026-01-10" },
  { id: "b", title: "Done Mar", readingStatus: "done", endDate: "2026-03-02" },
  { id: "c", title: "Done last year", readingStatus: "done", endDate: "2025-12-31" },
  { id: "d", title: "Reading", readingStatus: "reading", startDate: "2026-03-01" },
  { id: "e", title: "Queue", readingStatus: "toread" },
  { id: "f", title: "Lent", format: "Physical", ownershipStatus: "lent", readingStatus: "toread" },
];

describe("buildDigest", () => {
  it("matches the web digest rules", () => {
    const digest = buildDigest(books, 2026);
    expect(digest.totals).toEqual({ finished: 2, reading: 1, toRead: 2, lentOut: 1 });
    expect(digest.finished.map((b) => b.id)).toEqual(["b", "a"]);
    expect(digest.months[0]).toMatchObject({ label: "Jan", finished: 1, reading: 0 });
    expect(digest.months[2]).toMatchObject({ label: "Mar", finished: 1, reading: 1 });
  });
});

describe("library operations", () => {
  it("adds, replaces (keeping createdAt), and deletes", () => {
    const added = addBookOp({ id: "z", title: "New" })(books);
    expect(added[0].id).toBe("z");
    expect(() => addBookOp({ id: "a", title: "Dup" })(books)).toThrow(/already exists/);

    const withCreated = [{ id: "a", title: "Old", createdAt: 1 }];
    expect(replaceBookOp({ id: "a", title: "New", createdAt: 99 })(withCreated)[0]).toMatchObject({ title: "New", createdAt: 1 });
    expect(() => replaceBookOp({ id: "missing", title: "x" })(books)).toThrow(/not found/);

    expect(deleteBookOp("a")(books).some((b) => b.id === "a")).toBe(false);
  });

  it("re-applies the operation on a revision conflict", async () => {
    const snapshots = [
      { books: [{ id: "a", title: "A" }], revision: 1 },
      { books: [{ id: "a", title: "A" }, { id: "other", title: "From another device" }], revision: 2 },
    ];
    let loads = 0;
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: "premium", bookLimit: 100, readOnly: false }, error: null }) // plan_for_user
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: 3, error: null });
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: snapshots[Math.min(loads++, 1)], error: null }) }),
        }),
      }),
      rpc,
    } as unknown as SupabaseClient;

    const result = await mutateLibrary(supabase, "user", addBookOp({ id: "new", title: "Mine" }));
    expect(result.revision).toBe(3);
    expect(result.books.map((b) => b.id)).toEqual(["new", "a", "other"]);
    expect(rpc).toHaveBeenLastCalledWith("save_library_snapshot", expect.objectContaining({ p_expected_revision: 2 }));
  });
});

describe("library limits", () => {
  it("refuses to add a book past the 5000-book cap", () => {
    const full = Array.from({ length: 5000 }, (_, i) => ({ id: `b${i}`, title: "T" })) as BookRecord[];
    expect(() => addBookOp({ id: "new", title: "One more" })(full)).toThrow(/at most 5000/);
    expect(addBookOp({ id: "new", title: "Fits" })(full.slice(1))).toHaveLength(5000);
  });
});

describe("toEditions", () => {
  it("dedupes and normalises Open Library editions", () => {
    const entry = { title: "X", publish_date: "2001", physical_format: "Paperback", publishers: ["P"], isbn_13: ["978"] };
    const editions = toEditions([entry, { ...entry }, { title: "X", publish_date: "2010" }]);
    expect(editions).toHaveLength(2);
    expect(editions[0]).toMatchObject({ format: "Paperback", publisher: "P", isbn13: "978" });
  });
});

describe("plan enforcement", () => {
  const free = toPlan({ id: "free", bookLimit: 5, baseLimit: 5, readOnly: false });
  const readOnly = toPlan({ id: "free", bookLimit: 5, baseLimit: 5, readOnly: true, planStatus: "expired" });

  it("blocks all writes when read-only", () => {
    expect(() => assertCanWrite(readOnly, 3, 3)).toThrow(expect.objectContaining({ code: "read_only", status: 403 }));
    expect(() => assertCanWrite(readOnly, 3, 2)).toThrow(/read-only/);
  });

  it("blocks growth past the limit but allows edits and deletes when over it", () => {
    expect(() => assertCanWrite(free, 5, 6)).toThrow(expect.objectContaining({ code: "book_limit_reached", status: 403 }));
    expect(() => assertCanWrite(free, 5, 6)).toThrow("You've reached your plan's limit of 5 books.");
    expect(() => assertCanWrite(free, 4, 5)).not.toThrow();
    expect(() => assertCanWrite(free, 8, 8)).not.toThrow();
    expect(() => assertCanWrite(free, 8, 7)).not.toThrow();
    expect(() => assertCanWrite(null, 0, 10)).not.toThrow();
  });

  it("maps the database's custom SQLSTATEs to read_only / book_limit_reached", () => {
    const ro = fromDatabaseError({ code: "BKRO1", message: "internal detail" }, "x");
    expect(ro).toMatchObject({ code: "read_only", status: 403 });
    expect(ro.message).not.toMatch(/internal/);
    const limit = fromDatabaseError({ code: "BKLM1", message: "You've reached your plan's limit of 115 books." }, "x");
    expect(limit).toMatchObject({ code: "book_limit_reached", status: 403, message: "You've reached your plan's limit of 115 books." });
    expect(fromDatabaseError({ code: "BKLM1", message: "garbage" }, "x").message).toBe("You've reached your plan's book limit.");
  });

  it("parses plan_for_user output defensively", () => {
    expect(toPlan(null)).toMatchObject({ plan: "free", readOnly: false });
    expect(
      toPlan({
        id: "premium",
        name: "Bookload Premium",
        bookLimit: 115,
        baseLimit: 100,
        extraSlots: 15,
        planStatus: "canceled",
        accessEndsAt: "2027-12-05T00:00:00+00:00",
        willRenew: false,
        billingSource: "payment",
        canShare: true,
      }),
    ).toEqual({
      plan: "premium",
      planName: "Bookload Premium",
      canShare: true,
      bookLimit: 115,
      baseLimit: 100,
      extraSlots: 15,
      planStatus: "canceled",
      readOnly: false,
      accessEndsAt: "2027-12-05T00:00:00.000Z",
      retentionEndsAt: null,
      willRenew: false,
      billingSource: "payment",
    });
    expect(toPlan({ id: "starter", planStatus: "weird", billingSource: "demo", bookLimit: "5" })).toMatchObject({
      plan: "free",
      planStatus: "active",
      billingSource: "default",
      bookLimit: 5,
    });
  });
});

describe("RevenueCat mapping", () => {
  const products: BillingProducts = {
    premiumProductId: "bookload_premium_yearly",
    slotProductIds: ["bookload_slots_15", "bookload_slots_50"],
  };
  const now = new Date("2026-12-05T00:00:00Z");
  const future = "2027-12-01T00:00:00Z";
  const past = "2026-11-01T00:00:00Z";
  const map = (subscriber: unknown) => mapSubscriber({ request_date: now.toISOString(), subscriber }, products, now);

  it("maps an active, renewing subscription (iOS key)", () => {
    const result = map({
      entitlements: { premium: { expires_date: future, product_identifier: "bookload_premium_yearly" } },
      subscriptions: { bookload_premium_yearly: { expires_date: future, store: "app_store", is_sandbox: false } },
    });
    expect(result.subscription).toEqual({
      expiresAt: "2027-12-01T00:00:00.000Z",
      willRenew: true,
      store: "app_store",
      status: "active",
      isSandbox: false,
    });
  });

  it("matches Android productId:basePlanId keys and keeps sandbox purchases", () => {
    const result = map({
      entitlements: { premium: { expires_date: future, product_identifier: "bookload_premium_yearly:yearly" } },
      subscriptions: { "bookload_premium_yearly:yearly": { expires_date: future, store: "play_store", is_sandbox: true } },
      non_subscriptions: {
        "bookload_slots_50:pack": [{ id: "rc_2", store_transaction_id: "GPA.3300-1111", purchase_date: past, store: "play_store", is_sandbox: true }],
      },
    });
    // Sandbox is carried through (subscriptions still grant Premium; packs are filtered in billing.ts).
    expect(result.subscription).toMatchObject({ willRenew: true, store: "play_store", status: "active", isSandbox: true });
    expect(result.purchases).toEqual([
      {
        transactionId: "GPA.3300-1111",
        productId: "bookload_slots_50",
        store: "play_store",
        purchasedAt: "2026-11-01T00:00:00.000Z",
        refundedAt: null,
        isSandbox: true,
      },
    ]);
    expect(baseProductId("bookload_premium_yearly:yearly")).toBe("bookload_premium_yearly");
  });

  it("bases expiry on the entitlement, using the subscription only for renewal info", () => {
    const later = "2028-01-01T00:00:00Z";
    const result = map({
      entitlements: { premium: { expires_date: later, product_identifier: "bookload_premium_yearly" } },
      subscriptions: { bookload_premium_yearly: { expires_date: future, store: "app_store" } },
    });
    expect(result.subscription?.expiresAt).toBe("2028-01-01T00:00:00.000Z");
  });

  it("maps canceled-but-not-expired as still active until expiry, without renewal", () => {
    const result = map({
      entitlements: { premium: { expires_date: future } },
      subscriptions: { bookload_premium_yearly: { expires_date: future, store: "app_store", unsubscribe_detected_at: past } },
    });
    expect(result.subscription).toEqual({
      expiresAt: "2027-12-01T00:00:00.000Z",
      willRenew: false,
      store: "app_store",
      status: "canceled",
      isSandbox: false,
    });
  });

  it("maps an expired subscription with its past end date (kept as history)", () => {
    const result = map({
      entitlements: { premium: { expires_date: past } },
      subscriptions: { bookload_premium_yearly: { expires_date: past, store: "play_store" } },
    });
    expect(result.subscription).toEqual({
      expiresAt: "2026-11-01T00:00:00.000Z",
      willRenew: false,
      store: "play_store",
      status: "canceled",
      isSandbox: false,
    });
  });

  it("ends a refunded subscription at the refund date", () => {
    const refundedAt = "2026-12-01T00:00:00Z";
    const result = map({
      entitlements: { premium: { expires_date: future } },
      subscriptions: { bookload_premium_yearly: { expires_date: future, refunded_at: refundedAt, store: "app_store" } },
    });
    expect(result.subscription).toMatchObject({ expiresAt: "2026-12-01T00:00:00.000Z", willRenew: false });
  });

  it("returns no subscription when RevenueCat shows nothing", () => {
    expect(map({ entitlements: {}, subscriptions: {}, non_subscriptions: {} })).toEqual({ subscription: null, purchases: [] });
    expect(map({}).subscription).toBeNull();
  });

  it("maps slot packs (including a refunded one) and ignores unknown products and bad ids", () => {
    const result = map({
      non_subscriptions: {
        bookload_slots_15: [
          { id: "rc_1", store_transaction_id: "2000000001", purchase_date: past, store: "app_store" },
          { id: "rc_1b", store_transaction_id: "2000000001", purchase_date: past, store: "app_store" },
          { id: "rc_3", store_transaction_id: "2000000003", purchase_date: past, store: "app_store", refunded_at: "2026-11-02T00:00:00Z" },
          { id: "rc_4", purchase_date: past, store: "stripe" },
          { id: "has spaces", purchase_date: past },
          "not an object",
        ],
        bookload_coins_999: [{ id: "rc_x", store_transaction_id: "9", purchase_date: past }],
      },
    });
    expect(result.purchases.map((p) => [p.transactionId, p.productId, p.store, p.refundedAt])).toEqual([
      ["2000000001", "bookload_slots_15", "app_store", null],
      ["2000000003", "bookload_slots_15", "app_store", "2026-11-02T00:00:00.000Z"],
      ["rc_4", "bookload_slots_15", null, null],
    ]);
    // The slot count is never taken from RevenueCat.
    expect(result.purchases[0]).not.toHaveProperty("slots");
  });

  it("treats a malformed payload as an upstream error, never as 'no purchases'", () => {
    for (const bad of [null, "oops", [], {}, { subscriber: null }, { subscriber: [] }, { subscriber: { subscriptions: [] } }, { subscriber: { entitlements: "x" } }]) {
      expect(() => mapSubscriber(bad, products, now)).toThrow(ApiError);
      try {
        mapSubscriber(bad, products, now);
      } catch (error) {
        expect((error as ApiError).code).toBe("upstream_error");
      }
    }
  });

  it("ignores garbage dates instead of trusting them", () => {
    const result = map({
      entitlements: { premium: { expires_date: "not a date" } },
      subscriptions: { bookload_premium_yearly: { expires_date: 12345, store: "app_store" } },
    });
    expect(result.subscription).toBeNull();
  });
});

describe("sandbox slot packs", () => {
  const tester = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const other = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
  const packs = [
    { transactionId: "1", productId: "bookload_slots_50", store: "app_store" as const, purchasedAt: null, refundedAt: null, isSandbox: true },
    { transactionId: "2", productId: "bookload_slots_15", store: "app_store" as const, purchasedAt: null, refundedAt: null, isSandbox: false },
  ];

  afterEach(() => {
    delete process.env.BILLING_SANDBOX_USER_IDS;
  });

  it("drops sandbox packs unless the user is allowlisted; real packs always count", () => {
    expect(recordablePurchases(tester, packs).map((p) => p.transactionId)).toEqual(["2"]);
    process.env.BILLING_SANDBOX_USER_IDS = ` ${tester.toUpperCase()} , not-a-uuid,`;
    expect(recordablePurchases(tester, packs).map((p) => p.transactionId)).toEqual(["1", "2"]);
    expect(recordablePurchases(other, packs).map((p) => p.transactionId)).toEqual(["2"]);
    process.env.BILLING_SANDBOX_USER_IDS = "";
    expect(recordablePurchases(tester, packs).map((p) => p.transactionId)).toEqual(["2"]);
  });
});

describe("admin subscription edits", () => {
  function fakeAdmin(existing: Record<string, unknown> | null) {
    const writes: Record<string, unknown>[] = [];
    const admin = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () =>
              table === "plans"
                ? { data: { id: "premium", kind: "plan" }, error: null }
                : { data: existing, error: null },
          }),
        }),
        upsert: async (row: Record<string, unknown>) => {
          writes.push(row);
          return { error: null };
        },
        delete: () => ({ eq: async () => ({ error: null }) }),
      }),
      rpc: async () => ({ data: { canShare: true }, error: null }),
    } as unknown as SupabaseClient;
    return { admin, writes };
  }
  const paid = {
    plan_id: "premium",
    status: "active",
    current_period_end: "2027-12-01T00:00:00+00:00",
    note: "",
    source: "payment",
    store: "play_store",
    will_renew: true,
  };

  it("keeps a store-paid row's source, store and will_renew on a note-only edit", async () => {
    const { admin, writes } = fakeAdmin(paid);
    await writeSubscription(admin, "admin-1", "user-1", { note: "Asked about refunds" });
    expect(writes[0]).toMatchObject({ source: "payment", store: "play_store", will_renew: true, note: "Asked about refunds" });
    expect(writes[0]).not.toHaveProperty("is_sandbox");

    // Re-sending the same plan and the same instant is not a change either.
    await writeSubscription(admin, "admin-1", "user-1", { planId: "premium", currentPeriodEnd: "2027-12-01T00:00:00.000Z" });
    expect(writes[1]).toMatchObject({ source: "payment", store: "play_store", will_renew: true });
  });

  it("turns the row into an admin grant when the end date or plan changes", async () => {
    const { admin, writes } = fakeAdmin(paid);
    await writeSubscription(admin, "admin-1", "user-1", { currentPeriodEnd: null });
    expect(writes[0]).toMatchObject({ source: "admin", store: null, will_renew: false, is_sandbox: false, current_period_end: null });

    const fresh = fakeAdmin(null);
    await writeSubscription(fresh.admin, "admin-1", "user-2", { planId: "premium", note: "comp" });
    expect(fresh.writes[0]).toMatchObject({ source: "admin", plan_id: "premium" });
  });
});
