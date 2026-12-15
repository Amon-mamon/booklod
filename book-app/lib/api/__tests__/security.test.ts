import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  parseAdminUserCreate,
  parseAdminUserPatch,
  parsePlanInput,
  parseSettingsPatch,
  parseUserId,
  parseUserListQuery,
} from "../admin-validation";
import { ApiError, readJson } from "../http";
import { clientIp, RATE_LIMITS, rateLimit, resetRateLimits } from "../rate-limit";
import { isValidWebhookAuth } from "../services/billing";
import { generateBookId, parseBook, parseProfilePatch, parseRevenueCatWebhook } from "../validation";

function chunkedRequest(chunks: Uint8Array[]): Request {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  // No Content-Length header: this is the case the old header-only check missed.
  return new Request("http://localhost/x", { method: "POST", body, duplex: "half" } as RequestInit);
}

async function apiErrorOf(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("expected an ApiError");
}

describe("readJson body cap", () => {
  it("rejects a chunked body without Content-Length once it passes the cap", async () => {
    const chunk = new Uint8Array(512 * 1024).fill(32); // spaces
    const error = await apiErrorOf(readJson(chunkedRequest([chunk, chunk, chunk, chunk, chunk])));
    expect(error.status).toBe(413);
  });

  it("rejects a declared Content-Length over the cap without reading", async () => {
    const request = new Request("http://localhost/x", {
      method: "POST",
      body: "{}",
      headers: { "content-length": String(3 * 1024 * 1024) },
    });
    expect((await apiErrorOf(readJson(request))).status).toBe(413);
  });

  it("parses a normal chunked JSON body", async () => {
    const enc = new TextEncoder();
    expect(await readJson(chunkedRequest([enc.encode('{"a":'), enc.encode("1}")]))).toEqual({ a: 1 });
  });

  it("returns 400 for invalid JSON", async () => {
    const request = new Request("http://localhost/x", { method: "POST", body: "{nope" });
    expect((await apiErrorOf(readJson(request))).status).toBe(400);
  });
});

describe("rateLimit", () => {
  beforeEach(() => resetRateLimits());

  it("allows up to the limit, then returns 429 until the window resets", async () => {
    const rule = { name: "t", limit: 3, windowMs: 1000 };
    for (let i = 0; i < 3; i++) await rateLimit(rule, "u1", 0);
    await expect(rateLimit(rule, "u1", 10)).rejects.toThrow(/Too many requests/);
    await expect(rateLimit(rule, "u2", 10)).resolves.toBeUndefined();
    await expect(rateLimit(rule, "u1", 1001)).resolves.toBeUndefined();
  });

  it("has a limit on the Open Library proxy", () => {
    expect(RATE_LIMITS.lookup.limit).toBeGreaterThan(0);
  });
});

describe("clientIp and rate limits per platform", () => {
  afterEach(() => vi.unstubAllEnvs());
  const request = (headers: Record<string, string>) => new Request("http://localhost/api/v1/plans", { headers });
  const spoofed = { "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2, 3.3.3.3" };

  it("on Cloudflare uses only cf-connecting-ip and ignores a spoofed X-Real-IP / X-Forwarded-For", () => {
    vi.stubEnv("HOSTING", "cloudflare");
    expect(clientIp(request({ ...spoofed, "cf-connecting-ip": "9.9.9.9" }))).toBe("9.9.9.9");
    expect(clientIp(request(spoofed))).toBe("unknown");
  });

  it("on Vercel never trusts cf-connecting-ip, which any client can send", () => {
    vi.stubEnv("HOSTING", "");
    expect(clientIp(request({ "cf-connecting-ip": "9.9.9.9" }))).toBe("unknown");
    expect(clientIp(request({ "cf-connecting-ip": "9.9.9.9", "x-real-ip": "1.1.1.1" }))).toBe("1.1.1.1");
    expect(clientIp(request({ "cf-connecting-ip": "9.9.9.9", "x-forwarded-for": "2.2.2.2, 3.3.3.3" }))).toBe("3.3.3.3");
  });

  it("fails closed on Cloudflare without the service key, instead of an in-memory limit", async () => {
    resetRateLimits();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("HOSTING", "cloudflare");
    await expect(rateLimit(RATE_LIMITS.public, "1.1.1.1")).rejects.toMatchObject({ code: "server_misconfigured" });
    vi.stubEnv("HOSTING", "");
    await expect(rateLimit(RATE_LIMITS.public, "1.1.1.1")).resolves.toBeUndefined();
  });
});

describe("plan cannot be smuggled through the profile", () => {
  it("rejects any plan field; plans are server-owned", () => {
    for (const plan of ["premium", "free", "plus'; drop table", 1, null]) {
      expect(() => parseProfilePatch({ plan })).toThrow(/plan/);
      expect(() => parseProfilePatch({ plan, name: "Ana" })).toThrow(ApiError);
    }
  });
});

describe("RevenueCat webhook auth", () => {
  const secret = "Bearer s3cret-webhook-value";
  it("accepts only the exact header value, in constant time", () => {
    expect(isValidWebhookAuth(secret, secret)).toBe(true);
    expect(isValidWebhookAuth(null, secret)).toBe(false);
    expect(isValidWebhookAuth("", secret)).toBe(false);
    expect(isValidWebhookAuth("Bearer wrong", secret)).toBe(false);
    expect(isValidWebhookAuth(secret.toUpperCase(), secret)).toBe(false);
    expect(isValidWebhookAuth(`${secret}x`, secret)).toBe(false);
    // An unset secret never matches, not even an empty header.
    expect(isValidWebhookAuth("", "")).toBe(false);
  });
});

describe("RevenueCat webhook parsing", () => {
  const uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";
  it("accepts only UUID app_user_ids, lower-cased", () => {
    expect(parseRevenueCatWebhook({ event: { type: "renewal", app_user_id: uuid.toUpperCase() } })).toMatchObject({
      type: "RENEWAL",
      appUserId: uuid,
    });
    for (const id of ["$RCAnonymousID:123", `${uuid}x`, "' or 1=1 --", 7, null, undefined]) {
      expect(parseRevenueCatWebhook({ event: { type: "RENEWAL", app_user_id: id } }).appUserId).toBeNull();
    }
  });

  it("drops invalid ids and caps transfer lists", () => {
    const event = parseRevenueCatWebhook({
      event: {
        type: "TRANSFER",
        transferred_from: [uuid, "not-a-uuid"],
        transferred_to: Array.from({ length: 50 }, () => uuid),
        transaction_id: "bad id with spaces",
        product_id: "booklod_slots_15",
      },
    });
    expect(event.transferUserIds).toEqual([uuid]);
    expect(event.transactionId).toBeNull();
    expect(event.productId).toBe("booklod_slots_15");
  });

  it("rejects bodies without an event object", () => {
    expect(() => parseRevenueCatWebhook({})).toThrow(ApiError);
    expect(() => parseRevenueCatWebhook({ event: [] })).toThrow(ApiError);
    expect(() => parseRevenueCatWebhook({ event: { type: "<script>" } })).toThrow(/type/);
  });
});

describe("image URLs", () => {
  it("allows data URLs and Open Library / Google hosts only", () => {
    expect(parseBook({ title: "A", coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg" }, "b").coverUrl).toBeTruthy();
    expect(parseProfilePatch({ photoUrl: "https://lh3.googleusercontent.com/a/x" }).photoUrl).toBeTruthy();
    expect(() => parseBook({ title: "A", coverUrl: "https://tracker.example.com/p.gif" }, "b")).toThrow(/coverUrl/);
    expect(() => parseBook({ title: "A", coverUrl: "https://covers.openlibrary.org.evil.com/x.jpg" }, "b")).toThrow();
    expect(() => parseBook({ title: "A", coverUrl: "https://user:pw@covers.openlibrary.org/x" }, "b")).toThrow();
    expect(() => parseBook({ title: "A", coverUrl: "data:image/svg+xml;base64,PHN2Zz4=" }, "b")).toThrow();
  });
});

describe("generateBookId", () => {
  it("uses crypto randomness and fits the id pattern", () => {
    const ids = new Set(Array.from({ length: 200 }, generateBookId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^b_[a-f0-9]{32}$/);
  });
});

describe("admin validation", () => {
  it("parses a plan price change", () => {
    expect(parsePlanInput({ priceCents: 12900 }, "update")).toEqual({ price_cents: 12900 });
    expect(parsePlanInput({ bookLimit: null }, "update")).toEqual({ book_limit: null });
    expect(() => parsePlanInput({}, "update")).toThrow(/Nothing to update/);
    expect(() => parsePlanInput({ priceCents: -1 }, "update")).toThrow(/priceCents/);
    expect(() => parsePlanInput({ priceCents: 1.5 }, "update")).toThrow(/priceCents/);
    expect(() => parsePlanInput({ billingInterval: "week" }, "update")).toThrow(/billingInterval/);
  });

  it("validates slot packs and store product ids", () => {
    expect(parsePlanInput({ slots: 15, storeProductId: "booklod_slots_15" }, "update")).toEqual({
      slots: 15,
      store_product_id: "booklod_slots_15",
    });
    expect(parsePlanInput({ slots: null, storeProductId: "" }, "update")).toEqual({ slots: null, store_product_id: null });
    expect(() => parsePlanInput({ slots: 0 }, "update")).toThrow(/slots/);
    expect(() => parsePlanInput({ slots: 1001 }, "update")).toThrow(/slots/);
    expect(() => parsePlanInput({ slots: 15, kind: "plan" }, "update")).toThrow(/add-ons/);
    expect(() => parsePlanInput({ storeProductId: "Booklod Slots!" }, "update")).toThrow(/storeProductId/);
    expect(() => parsePlanInput({ selfService: true }, "update")).toThrow(/selfService/);
    expect(parsePlanInput({ selfService: false }, "update")).toEqual({ self_service: false });
  });

  it("requires id and name to create a plan", () => {
    expect(() => parsePlanInput({ name: "X" }, "create")).toThrow(/id/);
    expect(() => parsePlanInput({ id: "gold" }, "create")).toThrow(/name/);
    expect(() => parsePlanInput({ id: "Gold!", name: "X" }, "create")).toThrow(/Plan ids/);
    expect(parsePlanInput({ id: "gold", name: "Gold", features: [" a "] }, "create")).toEqual({
      id: "gold",
      name: "Gold",
      features: ["a"],
    });
  });

  it("parses subscription edits", () => {
    const patch = parseAdminUserPatch({
      subscription: { planId: "premium", status: "active", currentPeriodEnd: "2027-11-07", note: "comp" },
    });
    expect(patch.subscription).toMatchObject({ planId: "premium", status: "active", note: "comp" });
    expect(patch.subscription?.currentPeriodEnd).toMatch(/^2027-11-07T/);
    expect(parseAdminUserPatch({ subscription: { currentPeriodEnd: null } }).subscription).toEqual({ currentPeriodEnd: null });
    expect(() => parseAdminUserPatch({ subscription: { status: "free" } })).toThrow(/status/);
    expect(() => parseAdminUserPatch({ role: "admin" })).toThrow(/Nothing to update/);
  });

  it("validates new users", () => {
    expect(parseAdminUserCreate({ email: " A@B.co ", password: "" })).toEqual({ email: "a@b.co" });
    expect(() => parseAdminUserCreate({ email: "nope" })).toThrow(/email/);
    expect(() => parseAdminUserCreate({ email: "a@b.co", password: "short" })).toThrow(/password/);
  });

  it("rejects unknown settings and bad ids", () => {
    expect(parseSettingsPatch({ announcement_enabled: true })).toEqual({ announcement_enabled: true });
    expect(() => parseSettingsPatch({ service_role_key: "x" })).toThrow(/Unknown setting/);
    expect(() => parseSettingsPatch({ support_email: "not-an-email" })).toThrow(/support_email/);
    expect(() => parseUserId("../etc")).toThrow(/user id/);
  });

  it("escapes LIKE wildcards in user search", () => {
    expect(parseUserListQuery(new URLSearchParams("search=100%_off")).search).toBe("100\\%\\_off");
    expect(() => parseUserListQuery(new URLSearchParams("limit=5000"))).toThrow(/limit/);
  });
});
