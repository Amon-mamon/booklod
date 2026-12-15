import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Minimal in-memory stand-in for the Supabase client used by the API.
const FREE_PLAN = {
  id: "free",
  name: "Free",
  canShare: true,
  bookLimit: 5,
  baseLimit: 5,
  extraSlots: 0,
  planStatus: "active",
  readOnly: false,
  accessEndsAt: "2027-03-05T00:00:00+00:00",
  retentionEndsAt: null,
  willRenew: false,
  billingSource: "default",
};
const EXPIRED_PLAN = {
  ...FREE_PLAN,
  canShare: false,
  planStatus: "expired",
  readOnly: true,
  retentionEndsAt: "2028-03-05T00:00:00+00:00",
};
const BILLING_PLANS = [
  { id: "premium", kind: "plan", slots: null, store_product_id: "booklod_premium_yearly" },
  { id: "slots_15", kind: "addon", slots: 15, store_product_id: "booklod_slots_15" },
  { id: "slots_50", kind: "addon", slots: 50, store_product_id: "booklod_slots_50" },
];

const state = vi.hoisted(() => ({
  user: { id: "user-1", email: "reader@example.com", user_metadata: {}, app_metadata: { provider: "email" } } as unknown,
  validToken: "good-token",
  library: { books: [] as unknown[], revision: 0 },
  profile: null as unknown,
  plan: {} as Record<string, unknown>,
  isAdmin: false,
  knownUsers: [] as string[],
  plans: [] as Record<string, unknown>[],
  rpcCalls: [] as { name: string; args: unknown }[],
  rateLimitResult: { data: 0, error: null } as { data: number | null; error: unknown },
  /** In-memory Storage: "bucket/path" keys. */
  objects: new Set<string>(),
  removed: [] as string[],
  events: [] as string[],
  /** Set: another device changes photoUrl to this right before the next profile merge. */
  photoChangedMeanwhile: null as string | null,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: async (token: string) =>
        token === state.validToken
          ? { data: { user: state.user }, error: null }
          : { data: { user: null }, error: { message: "invalid" } },
      admin: {
        getUserById: async (id: string) =>
          state.knownUsers.includes(id)
            ? { data: { user: { id } }, error: null }
            : { data: { user: null }, error: { message: "User not found" } },
        deleteUser: async (id: string) => {
          state.events.push(`deleteUser:${id}`);
          return { error: null };
        },
      },
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string) => {
          state.objects.add(`${bucket}/${path}`);
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          for (const path of paths) {
            state.objects.delete(`${bucket}/${path}`);
            state.removed.push(`${bucket}/${path}`);
          }
          state.events.push(`remove:${bucket}`);
          return { data: [], error: null };
        },
        list: async (prefix: string, options: { limit: number; offset: number }) => ({
          data: [...state.objects]
            .filter((key) => key.startsWith(`${bucket}/${prefix}/`))
            .sort()
            .slice(options.offset, options.offset + options.limit)
            .map((key) => ({ name: key.slice(bucket.length + prefix.length + 2), id: "x", created_at: new Date().toISOString() })),
          error: null,
        }),
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            table === "libraries"
              ? { data: state.library, error: null }
              : { data: state.profile ? { data: state.profile } : null, error: null },
        }),
        not: async () => ({ data: table === "plans" ? state.plans : [], error: null }),
      }),
      upsert: async (row: { data: unknown }) => {
        state.profile = row.data;
        return { error: null };
      },
    }),
    rpc: async (name: string, args: { p_expected_revision: number; p_books: unknown[] }) => {
      state.rpcCalls.push({ name, args });
      if (name === "rate_limit_hit") return state.rateLimitResult;
      if (name === "my_plan" || name === "plan_for_user") return { data: state.plan, error: null };
      if (name === "is_admin") return { data: state.isAdmin, error: null };
      if (name === "merge_profile_data") {
        const merge = args as unknown as { p_changes: Record<string, unknown>; p_check_photo: boolean; p_expected_photo: string };
        if (state.photoChangedMeanwhile !== null) {
          state.profile = { ...(state.profile as object), photoUrl: state.photoChangedMeanwhile };
          state.photoChangedMeanwhile = null;
        }
        const row = state.profile as Record<string, unknown> | null;
        if (!row) return { data: false, error: null };
        if (merge.p_check_photo && String(row.photoUrl ?? "") !== merge.p_expected_photo) return { data: false, error: null };
        state.profile = { ...row, ...merge.p_changes };
        return { data: true, error: null };
      }
      if (name.startsWith("billing_")) return { data: true, error: null };
      if (name === "publish_my_shelf") {
        if (state.plan.readOnly) return { data: null, error: { code: "BKRO1", message: "read-only" } };
        return state.plan.canShare
          ? { data: "A".repeat(32), error: null }
          : { data: null, error: { code: "42501", message: "not included" } };
      }
      if (name !== "save_library_snapshot") return { data: null, error: { code: "42883", message: "no such function" } };
      if (args.p_expected_revision !== state.library.revision) return { data: null, error: null };
      state.library = { books: args.p_books, revision: state.library.revision + 1 };
      return { data: state.library.revision, error: null };
    },
  }),
}));

import { GET as getLibrary } from "../../../app/api/v1/library/route";
import { POST as addBook } from "../../../app/api/v1/library/books/route";
import { DELETE as deleteBook, PUT as putBook } from "../../../app/api/v1/library/books/[id]/route";
import { DELETE as deleteMe, GET as getMe, PATCH as patchMe } from "../../../app/api/v1/me/route";
import { POST as share } from "../../../app/api/v1/share/route";
import { GET as adminUsers } from "../../../app/api/v1/admin/users/route";
import { POST as billingSync } from "../../../app/api/v1/billing/sync/route";
import { POST as billingWebhook } from "../../../app/api/v1/billing/webhook/route";
import { PUT as putLibrary } from "../../../app/api/v1/library/route";
import { resetRateLimits } from "../rate-limit";

function req(path: string, init: RequestInit = {}, token = state.validToken) {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  state.library = { books: [], revision: 0 };
  state.profile = null;
  state.plan = { ...FREE_PLAN };
  state.isAdmin = false;
  state.knownUsers = [];
  state.plans = BILLING_PLANS;
  delete process.env.REVENUECAT_SECRET_API_KEY;
  delete process.env.REVENUECAT_WEBHOOK_AUTH;
  vi.unstubAllGlobals();
  state.rpcCalls = [];
  state.rateLimitResult = { data: 0, error: null };
  state.objects = new Set();
  state.removed = [];
  state.events = [];
  state.photoChangedMeanwhile = null;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  resetRateLimits();
});

describe("API routes", () => {
  it("rejects missing or invalid tokens with 401", async () => {
    const res = await getLibrary(new Request("http://localhost/api/v1/library"));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
    expect((await getLibrary(req("/api/v1/library", {}, "bad"))).status).toBe(401);
  });

  it("creates the default profile on first GET /me", async () => {
    const res = await getMe(req("/api/v1/me"));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.profile).toMatchObject({
      name: "reader",
      namePromptDone: false,
      plan: "free",
      planName: "Free",
      bookLimit: 5,
      baseLimit: 5,
      readOnly: false,
      planStatus: "active",
      billingSource: "default",
      provider: "Email",
      avatarInitial: "R",
    });
    expect(body.profile.accessEndsAt).toBe("2027-03-05T00:00:00.000Z");
    expect(state.profile).not.toHaveProperty("bookLimit");
    expect(state.profile).not.toBeNull();
  });

  it("refuses library writes when the service key is missing", async () => {
    const res = await addBook(req("/api/v1/library/books", { method: "POST", body: JSON.stringify({ book: { title: "Dune" } }) }));
    expect(res.status).toBe(500);
    expect((await res.json()).error.code).toBe("server_misconfigured");
    expect(state.library.revision).toBe(0);
  });

  it("uses the shared rate limit when configured, and memory if the database call fails", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const patch = () => patchMe(req("/api/v1/me", { method: "PATCH", body: JSON.stringify({ name: "Ana" }) }));

    state.rateLimitResult = { data: 12, error: null };
    const limited = await patch();
    expect(limited.status).toBe(429);
    expect((await limited.json()).error.message).toMatch(/12 seconds/);

    state.rateLimitResult = { data: null, error: { message: "down" } };
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await patch()).status).toBe(200);
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it("supports the full book lifecycle", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const created = await addBook(req("/api/v1/library/books", { method: "POST", body: JSON.stringify({ book: { title: "Dune" } }) }));
    expect(created.status).toBe(201);
    const { book } = await created.json();
    expect(book.id).toMatch(/^b_/);

    const updated = await putBook(
      req(`/api/v1/library/books/${book.id}`, { method: "PUT", body: JSON.stringify({ book: { title: "Dune", readingStatus: "reading" } }) }),
      ctx(book.id),
    );
    expect((await updated.json()).book.readingStatus).toBe("reading");

    const list = await (await getLibrary(req("/api/v1/library"))).json();
    expect(list).toMatchObject({ revision: 2, books: [{ id: book.id }] });

    const removed = await deleteBook(req(`/api/v1/library/books/${book.id}`, { method: "DELETE" }), ctx(book.id));
    expect(await removed.json()).toEqual({ revision: 3 });
    expect((await deleteBook(req(`/api/v1/library/books/${book.id}`, { method: "DELETE" }), ctx(book.id))).status).toBe(404);
  });

  it("returns 400 for invalid input", async () => {
    const res = await addBook(req("/api/v1/library/books", { method: "POST", body: "{not json" }));
    expect(res.status).toBe(400);
    const missingTitle = await addBook(req("/api/v1/library/books", { method: "POST", body: JSON.stringify({ book: {} }) }));
    expect((await missingTitle.json()).error.message).toMatch(/title/);
  });

  it("rejects a plan in PATCH /me and never calls set_my_plan", async () => {
    const res = await patchMe(req("/api/v1/me", { method: "PATCH", body: JSON.stringify({ plan: "premium", name: "Ana" }) }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/plan/);
    expect(state.rpcCalls.map((c) => c.name)).not.toContain("set_my_plan");
    expect(state.profile).toBeNull();
  });

  it("ignores plan fields written straight into profiles.data", async () => {
    state.profile = { name: "Sneaky", plan: "premium", bookLimit: 5000, readOnly: false };
    state.plan = { ...EXPIRED_PLAN };
    const { profile } = await (await getMe(req("/api/v1/me"))).json();
    expect(profile).toMatchObject({ plan: "free", bookLimit: 5, readOnly: true, canShare: false });
  });

  it("refuses to publish a shelf without sharing, and while read-only", async () => {
    state.plan = { ...FREE_PLAN, canShare: false };
    const res = await share(req("/api/v1/share", { method: "POST" }));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("forbidden");

    state.plan = { ...EXPIRED_PLAN };
    const readOnly = await share(req("/api/v1/share", { method: "POST" }));
    expect(readOnly.status).toBe(403);
    expect((await readOnly.json()).error.code).toBe("read_only");
  });

  it("blocks every library write in Read-Only Mode with read_only", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    state.library = { books: [{ id: "b_1", title: "Kept" }], revision: 1 };
    state.plan = { ...EXPIRED_PLAN };

    const add = await addBook(req("/api/v1/library/books", { method: "POST", body: JSON.stringify({ book: { title: "Dune" } }) }));
    expect(add.status).toBe(403);
    const body = await add.json();
    expect(body.error.code).toBe("read_only");
    expect(body.error.message).toMatch(/read-only.*Booklod Premium/);

    const edit = await putBook(
      req("/api/v1/library/books/b_1", { method: "PUT", body: JSON.stringify({ book: { title: "Edited" } }) }),
      ctx("b_1"),
    );
    expect((await edit.json()).error.code).toBe("read_only");
    const del = await deleteBook(req("/api/v1/library/books/b_1", { method: "DELETE" }), ctx("b_1"));
    expect((await del.json()).error.code).toBe("read_only");
    const replace = await putLibrary(req("/api/v1/library", { method: "PUT", body: JSON.stringify({ books: [], expectedRevision: 1 }) }));
    expect((await replace.json()).error.code).toBe("read_only");

    expect(state.library).toEqual({ books: [{ id: "b_1", title: "Kept" }], revision: 1 });
    expect(state.rpcCalls.map((c) => c.name)).not.toContain("save_library_snapshot");
  });

  it("blocks growth past the plan limit with book_limit_reached, but still allows edits and deletes", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const books = Array.from({ length: 6 }, (_, i) => ({ id: `b_${i}`, title: `T${i}` }));
    state.library = { books, revision: 1 }; // over the Free limit of 5 (e.g. after a refund)

    const add = await addBook(req("/api/v1/library/books", { method: "POST", body: JSON.stringify({ book: { title: "Dune" } }) }));
    expect(add.status).toBe(403);
    const body = await add.json();
    expect(body.error).toEqual({ code: "book_limit_reached", message: "You've reached your plan's limit of 5 books." });

    const edit = await putBook(
      req("/api/v1/library/books/b_0", { method: "PUT", body: JSON.stringify({ book: { title: "Edited" } }) }),
      ctx("b_0"),
    );
    expect(edit.status).toBe(200);
    expect((await deleteBook(req("/api/v1/library/books/b_1", { method: "DELETE" }), ctx("b_1"))).status).toBe(200);
  });

  it("reports isAdmin on GET /me", async () => {
    state.isAdmin = true;
    expect((await (await getMe(req("/api/v1/me"))).json()).isAdmin).toBe(true);
  });

  it("returns 403 from the admin API for non-admins, and 500 when the service key is missing", async () => {
    expect((await adminUsers(req("/api/v1/admin/users"))).status).toBe(403);
    expect((await adminUsers(req("/api/v1/admin/users", {}, "bad"))).status).toBe(401);
    state.isAdmin = true;
    const res = await adminUsers(req("/api/v1/admin/users"));
    expect(res.status).toBe(500);
    expect((await res.json()).error.code).toBe("server_misconfigured");
  });

  it("rate-limits writes per user", async () => {
    let last = 0;
    for (let i = 0; i < 62; i++) {
      last = (await patchMe(req("/api/v1/me", { method: "PATCH", body: JSON.stringify({ name: `n${i}` }) }))).status;
    }
    expect(last).toBe(429);
  });
});

describe("display names (GET/PATCH /me)", () => {
  const patch = (body: unknown) => patchMe(req("/api/v1/me", { method: "PATCH", body: JSON.stringify(body) }));
  const googleUser = {
    id: "user-1",
    email: "jane.doe@example.com",
    user_metadata: { full_name: "  Jane Doe ", avatar_url: "https://lh3.googleusercontent.com/a" },
    app_metadata: { provider: "google" },
  };
  const emailUser = state.user;
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  });
  afterEach(() => {
    state.user = emailUser;
  });

  it("defaults to the Google full name, never the full email", async () => {
    state.user = googleUser;
    const { profile } = await (await getMe(req("/api/v1/me"))).json();
    expect(profile).toMatchObject({ name: "Jane Doe", avatarInitial: "J", provider: "Google", namePromptDone: false });
    expect(state.profile).toMatchObject({ name: "Jane Doe", namePromptDone: false });
  });

  it("defaults to the email prefix without an OAuth name, and never to an email-like OAuth name", async () => {
    state.user = { ...googleUser, email: "jane.doe@example.com", user_metadata: { full_name: "jane.doe@example.com" } };
    const { profile } = await (await getMe(req("/api/v1/me"))).json();
    expect(profile.name).toBe("jane.doe");
    expect(profile.name).not.toContain("@");
    expect(profile.namePromptDone).toBe(false);
  });

  it("doesn't default to a name that breaks the name rules", async () => {
    state.user = { ...googleUser, email: "a@example.com", user_metadata: { full_name: "\u202Eevil" } };
    const { profile } = await (await getMe(req("/api/v1/me"))).json();
    expect(profile.name).toBe("");
    state.profile = null;
    state.user = { ...googleUser, email: `${"x".repeat(60)}@example.com`, user_metadata: { full_name: "y".repeat(60) } };
    const { profile: long } = await (await getMe(req("/api/v1/me"))).json();
    expect(long.name).toBe("x".repeat(40));
  });

  it("treats existing profiles without the flag (or with a non-boolean one) as not done", async () => {
    state.profile = { name: "Old Name", email: "reader@example.com" };
    expect((await (await getMe(req("/api/v1/me"))).json()).profile.namePromptDone).toBe(false);
    state.profile = { name: "Old Name", namePromptDone: "true" };
    expect((await (await getMe(req("/api/v1/me"))).json()).profile.namePromptDone).toBe(false);
  });

  it("a valid name is trimmed, saved and marks the name screen done", async () => {
    const res = await patch({ name: "  ana.maría  " });
    expect(res.status).toBe(200);
    expect((await res.json()).profile).toMatchObject({ name: "ana.maría", avatarInitial: "A", namePromptDone: true });
    expect(state.profile).toMatchObject({ name: "ana.maría", namePromptDone: true });
  });

  it("skip for now sets only the flag", async () => {
    const res = await patch({ namePromptDone: true });
    expect(res.status).toBe(200);
    expect((await res.json()).profile).toMatchObject({ name: "reader", namePromptDone: true });
    expect(state.profile).toMatchObject({ namePromptDone: true });
  });

  it("never resets the flag once it is true", async () => {
    state.profile = { name: "Ana", namePromptDone: true };
    const res = await patch({ notifications: { productUpdates: true } });
    expect((await res.json()).profile.namePromptDone).toBe(true);
  });

  it("rejects namePromptDone other than true", async () => {
    for (const value of [false, "true", 1, null, {}]) {
      const res = await patch({ namePromptDone: value });
      expect(res.status, JSON.stringify(value)).toBe(400);
      expect((await res.json()).error.code).toBe("bad_request");
    }
    expect(state.profile).toBeNull();
  });

  it("rejects invalid names with a clear message and saves nothing", async () => {
    const cases: [unknown, RegExp][] = [
      ["A", /2-40 characters/],
      ["   ", /2-40 characters/],
      ["", /2-40 characters/],
      ["x".repeat(41), /2-40 characters/],
      ["x".repeat(500), /2-40 characters/],
      ["jane@example.com", /@/],
      ["Ana\u0000Bot", /aren't allowed/],
      ["Ana\nBot", /aren't allowed/],
      ["Ana\u202Etob", /aren't allowed/],
      [42, /must be a string/],
    ];
    for (const [name, message] of cases) {
      const res = await patch({ name });
      expect(res.status, String(name)).toBe(400);
      const { error } = await res.json();
      expect(error.code).toBe("bad_request");
      expect(error.message).toMatch(message);
    }
    expect(state.profile).toBeNull();
  });

  it("accepts 2 and 40 characters, counting emoji as one", async () => {
    expect((await patch({ name: "Al" })).status).toBe(200);
    expect((await patch({ name: "x".repeat(40) })).status).toBe(200);
    expect((await patch({ name: "📚".repeat(40) })).status).toBe(200);
  });
});

describe("billing routes", () => {
  const USER = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const WEBHOOK_SECRET = "Bearer whsec-test-value";
  const future = new Date(Date.now() + 200 * 86_400_000).toISOString();

  function rcResponse(body: unknown, status = 200) {
    return vi.fn(async () => new Response(JSON.stringify(body), { status }));
  }

  function webhook(body: unknown, auth: string | null = WEBHOOK_SECRET) {
    return new Request("http://localhost/api/v1/billing/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(auth === null ? {} : { Authorization: auth }) },
      body: JSON.stringify(body),
    });
  }

  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    process.env.REVENUECAT_SECRET_API_KEY = "sk_test";
    process.env.REVENUECAT_WEBHOOK_AUTH = WEBHOOK_SECRET;
  });

  it("sync reads RevenueCat (never the body) and returns the profile", async () => {
    const fetchMock = rcResponse({
      subscriber: {
        entitlements: { premium: { expires_date: future, product_identifier: "booklod_premium_yearly" } },
        subscriptions: { booklod_premium_yearly: { expires_date: future, store: "app_store", is_sandbox: true } },
        non_subscriptions: { booklod_slots_15: [{ id: "rc1", store_transaction_id: "1000001", purchase_date: "2026-12-01T00:00:00Z", store: "app_store" }] },
      },
    });
    vi.stubGlobal("fetch", fetchMock);
    const res = await billingSync(
      req("/api/v1/billing/sync", { method: "POST", body: JSON.stringify({ subscription: { expiresAt: "2099-01-01" } }) }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).profile).toMatchObject({ plan: "free" });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.revenuecat.com/v1/subscribers/user-1");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk_test");
    const apply = state.rpcCalls.find((c) => c.name === "billing_apply_subscription");
    expect(apply?.args).toMatchObject({ p_user_id: "user-1", p_expires_at: future, p_will_renew: true, p_store: "app_store" });
    const purchase = state.rpcCalls.find((c) => c.name === "billing_record_purchase");
    expect(purchase?.args).toMatchObject({ p_transaction_id: "1000001", p_store_product_id: "booklod_slots_15" });
    expect(purchase?.args).not.toHaveProperty("p_slots");
  });

  it("sync needs a token, the RevenueCat key, and reports a RevenueCat outage as 502", async () => {
    expect((await billingSync(req("/api/v1/billing/sync", { method: "POST" }, "bad"))).status).toBe(401);

    delete process.env.REVENUECAT_SECRET_API_KEY;
    const misconfigured = await billingSync(req("/api/v1/billing/sync", { method: "POST" }));
    expect((await misconfigured.json()).error.code).toBe("server_misconfigured");

    process.env.REVENUECAT_SECRET_API_KEY = "sk_test";
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", rcResponse({ message: "down" }, 503));
    const down = await billingSync(req("/api/v1/billing/sync", { method: "POST" }));
    expect(down.status).toBe(502);
    expect((await down.json()).error.code).toBe("upstream_error");

    vi.stubGlobal("fetch", vi.fn(async () => { throw new DOMException("timed out", "TimeoutError"); }));
    expect((await billingSync(req("/api/v1/billing/sync", { method: "POST" }))).status).toBe(502);
    errorLog.mockRestore();
    expect(state.rpcCalls.map((c) => c.name)).not.toContain("billing_apply_subscription");
  });

  it("webhook rejects a missing or wrong Authorization header", async () => {
    const fetchMock = rcResponse({ subscriber: {} });
    vi.stubGlobal("fetch", fetchMock);
    state.knownUsers = [USER];
    const event = { event: { type: "INITIAL_PURCHASE", app_user_id: USER } };

    for (const auth of [null, "", "Bearer wrong", WEBHOOK_SECRET.toLowerCase(), WEBHOOK_SECRET.slice(0, -1), `${WEBHOOK_SECRET}x`]) {
      const res = await billingWebhook(webhook(event, auth));
      expect(res.status).toBe(401);
      expect((await res.json()).error.code).toBe("unauthorized");
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.rpcCalls.some((c) => c.name.startsWith("billing_"))).toBe(false);
  });

  it("webhook refuses everything when REVENUECAT_WEBHOOK_AUTH is unset", async () => {
    delete process.env.REVENUECAT_WEBHOOK_AUTH;
    const res = await billingWebhook(webhook({ event: { type: "TEST", app_user_id: USER } }, ""));
    expect(res.status).toBe(500);
  });

  it("webhook ignores non-UUID and unknown users with 200, without calling RevenueCat", async () => {
    const fetchMock = rcResponse({ subscriber: {} });
    vi.stubGlobal("fetch", fetchMock);
    for (const id of ["$RCAnonymousID:abc", "../admin", 42, USER]) {
      const res = await billingWebhook(webhook({ event: { type: "RENEWAL", app_user_id: id } }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, ignored: true });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("webhook syncs a known user from the REST API, and marks a refunded slot pack", async () => {
    state.knownUsers = [USER];
    const fetchMock = rcResponse({ subscriber: { entitlements: {}, subscriptions: {}, non_subscriptions: {} } });
    vi.stubGlobal("fetch", fetchMock);
    const res = await billingWebhook(
      webhook({ event: { type: "CANCELLATION", app_user_id: USER.toUpperCase(), product_id: "booklod_slots_50", transaction_id: "GPA.1234-5678" } }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ignored: false });
    expect(state.rpcCalls.find((c) => c.name === "billing_mark_refunded")?.args).toEqual({ p_transaction_id: "GPA.1234-5678" });
    // Sync first, then the refund, so a refund that beats the purchase record still sticks.
    const names = state.rpcCalls.map((c) => c.name);
    expect(names.indexOf("billing_apply_subscription")).toBeLessThan(names.indexOf("billing_mark_refunded"));
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(`https://api.revenuecat.com/v1/subscribers/${USER}`);
  });

  it("webhook does not mark a refund for the Premium subscription product", async () => {
    state.knownUsers = [USER];
    vi.stubGlobal("fetch", rcResponse({ subscriber: {} }));
    await billingWebhook(
      webhook({ event: { type: "CANCELLATION", app_user_id: USER, product_id: "booklod_premium_yearly", transaction_id: "999" } }),
    );
    expect(state.rpcCalls.map((c) => c.name)).not.toContain("billing_mark_refunded");
  });

  it("webhook falls back to original_app_user_id, then aliases, when app_user_id isn't a UUID", async () => {
    state.knownUsers = [USER];
    const fetchMock = rcResponse({ subscriber: {} });
    vi.stubGlobal("fetch", fetchMock);
    await billingWebhook(webhook({ event: { type: "RENEWAL", app_user_id: "$RCAnonymousID:1", original_app_user_id: USER } }));
    await billingWebhook(
      webhook({ event: { type: "RENEWAL", app_user_id: "$RCAnonymousID:1", aliases: ["$RCAnonymousID:1", 5, USER] } }),
    );
    expect(fetchMock.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual([
      `https://api.revenuecat.com/v1/subscribers/${USER}`,
      `https://api.revenuecat.com/v1/subscribers/${USER}`,
    ]);
  });

  it("sync grants a sandbox subscription but records sandbox slot packs only for allowlisted testers", async () => {
    const subscriber = {
      subscriber: {
        entitlements: { premium: { expires_date: future } },
        subscriptions: { booklod_premium_yearly: { expires_date: future, store: "app_store", is_sandbox: true } },
        non_subscriptions: {
          booklod_slots_50: [{ id: "rc_s", store_transaction_id: "3000000001", purchase_date: future, store: "app_store", is_sandbox: true }],
        },
      },
    };
    vi.stubGlobal("fetch", rcResponse(subscriber));
    await billingSync(req("/api/v1/billing/sync", { method: "POST" }));
    expect(state.rpcCalls.find((c) => c.name === "billing_apply_subscription")?.args).toMatchObject({ p_is_sandbox: true, p_will_renew: true });
    expect(state.rpcCalls.map((c) => c.name)).not.toContain("billing_record_purchase");

    state.user = { ...(state.user as object), id: USER };
    process.env.BILLING_SANDBOX_USER_IDS = USER;
    vi.stubGlobal("fetch", rcResponse(subscriber));
    await billingSync(req("/api/v1/billing/sync", { method: "POST" }));
    expect(state.rpcCalls.find((c) => c.name === "billing_record_purchase")?.args).toMatchObject({
      p_user_id: USER,
      p_transaction_id: "3000000001",
      p_is_sandbox: true,
    });
    delete process.env.BILLING_SANDBOX_USER_IDS;
    state.user = { ...(state.user as object), id: "user-1" };
  });

  it("account deletion needs the service role and then deletes the RevenueCat customer best-effort", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const misconfigured = await deleteMe(req("/api/v1/me", { method: "DELETE" }));
    expect(misconfigured.status).toBe(500);
    expect((await misconfigured.json()).error.code).toBe("server_misconfigured");

    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await deleteMe(req("/api/v1/me", { method: "DELETE" }))).status).toBe(204);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.revenuecat.com/v1/subscribers/user-1");
    expect(init.method).toBe("DELETE");
    errorLog.mockRestore();
  });

  it("webhook caps the body size", async () => {
    const big = { event: { type: "TEST", app_user_id: USER, pad: "x".repeat(70 * 1024) } };
    expect((await billingWebhook(webhook(big))).status).toBe(413);
  });
});

describe("uploaded images (Supabase Storage)", () => {
  const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).toString("base64")}`;
  const STORAGE = "https://example.supabase.co/storage/v1/object/public";
  const OWN_URL = /^https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/(book-covers|profile-photos)\/user-1\/[0-9a-f-]{36}\.png$/;
  const patch = (body: unknown) => patchMe(req("/api/v1/me", { method: "PATCH", body: JSON.stringify(body) }));

  it("POST /library/books returns and saves the Storage URL, never the data URL; DELETE removes the file", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const created = await addBook(req("/api/v1/library/books", { method: "POST", body: JSON.stringify({ book: { title: "Dune", coverUrl: PNG } }) }));
    expect(created.status).toBe(201);
    const { book } = await created.json();
    expect(book.coverUrl).toMatch(OWN_URL);
    expect(JSON.stringify(state.library)).not.toContain("data:");
    expect(state.objects.size).toBe(1);

    expect((await deleteBook(req(`/api/v1/library/books/${book.id}`, { method: "DELETE" }), ctx(book.id))).status).toBe(200);
    expect(state.objects.size).toBe(0);
  });

  it("PUT /library/books rejects another user's cover URL without touching Storage", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    state.library = { books: [{ id: "b_1", title: "Kept" }], revision: 1 };
    const foreign = `${STORAGE}/book-covers/other-user/00000000-0000-4000-8000-000000000001.jpg`;
    const res = await putBook(
      req("/api/v1/library/books/b_1", { method: "PUT", body: JSON.stringify({ book: { title: "Kept", coverUrl: foreign } }) }),
      ctx("b_1"),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/coverUrl/);
    expect(state.library.revision).toBe(1);
    expect(state.removed).toEqual([]);
  });

  it("PATCH /me uploads a new photo and deletes the previous one after saving", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const first = (await (await patch({ photoUrl: PNG })).json()).profile.photoUrl;
    expect(first).toMatch(OWN_URL);
    expect((state.profile as { photoUrl: string }).photoUrl).toBe(first);

    const second = (await (await patch({ photoUrl: PNG })).json()).profile.photoUrl;
    expect(second).not.toBe(first);
    expect(state.removed).toEqual([first.slice(`${STORAGE}/`.length)]);

    // Sending the current photo back is fine; removing it deletes the file.
    expect((await patch({ photoUrl: second })).status).toBe(200);
    expect((await patch({ photoUrl: "" })).status).toBe(200);
    expect(state.objects.size).toBe(0);
  });

  it("PATCH /me keeps an old WebP photo sent back unchanged, but refuses a new one", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const webp = (extra: number) =>
      `data:image/webp;base64,${Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(16), Buffer.from([extra])]).toString("base64")}`;
    state.profile = { name: "reader", photoUrl: webp(1) };
    const same = await patch({ name: "ana", photoUrl: webp(1) });
    expect(same.status).toBe(200);
    expect(state.profile).toMatchObject({ name: "ana", photoUrl: webp(1) });
    expect(state.objects.size).toBe(0);

    const changed = await patch({ photoUrl: webp(2) });
    expect(changed.status).toBe(400);
    expect((state.profile as { photoUrl: string }).photoUrl).toBe(webp(1));
    expect(state.objects.size).toBe(0);
  });

  it("PATCH /me rejects someone else's photo URL and an own URL that isn't the current photo", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const foreign = await patch({ photoUrl: `${STORAGE}/profile-photos/other-user/00000000-0000-4000-8000-000000000001.jpg` });
    expect(foreign.status).toBe(400);
    const cover = await patch({ photoUrl: `${STORAGE}/book-covers/user-1/00000000-0000-4000-8000-000000000001.jpg` });
    expect(cover.status).toBe(400);
    const stale = await patch({ photoUrl: `${STORAGE}/profile-photos/user-1/00000000-0000-4000-8000-000000000001.jpg` });
    expect(stale.status).toBe(409);
    expect((state.profile as { photoUrl?: string } | null)?.photoUrl || "").toBe("");
  });

  it("PATCH /me never deletes a photo that isn't the user's own upload", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    // Written straight into the row (RLS allows it): another user's object.
    const foreign = `${STORAGE}/profile-photos/other-user/00000000-0000-4000-8000-000000000001.jpg`;
    state.profile = { name: "reader", photoUrl: foreign };
    expect((await patch({ photoUrl: "" })).status).toBe(200);
    expect(state.removed).toEqual([]);
  });

  it("a name-only PATCH /me never touches Storage and can't bring back a replaced photo", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    expect((await patch({ name: "ana" })).status).toBe(200);
    expect(state.events).toEqual([]);
    // Another request replaced the photo after this one loaded the profile: only "name" is written.
    const photo = `${STORAGE}/profile-photos/user-1/00000000-0000-4000-8000-000000000009.png`;
    state.profile = { ...(state.profile as object), photoUrl: photo };
    expect((await patch({ name: "bea" })).status).toBe(200);
    expect(state.profile).toMatchObject({ name: "bea", photoUrl: photo });
  });

  it("PATCH /me saves the canonical URL, not a /../ or backslash variant", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const photo = `${STORAGE}/profile-photos/user-1/00000000-0000-4000-8000-000000000009.png`;
    state.profile = { name: "reader", photoUrl: photo };
    for (const variant of [
      "https://EXAMPLE.supabase.co/storage/v1/object/x/../public/profile-photos/user-1/00000000-0000-4000-8000-000000000009.png",
      "https://example.supabase.co/storage\\v1\\object\\public\\profile-photos\\user-1\\00000000-0000-4000-8000-000000000009.png",
    ]) {
      const res = await patch({ photoUrl: variant });
      expect(res.status).toBe(200);
      expect((await res.json()).profile.photoUrl).toBe(photo);
      expect((state.profile as { photoUrl: string }).photoUrl).toBe(photo);
    }
    expect(state.removed).toEqual([]);
  });

  it("PATCH /me with a photo refuses to save when the stored photo changed meanwhile, and removes its upload", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    state.profile = { name: "reader", photoUrl: "" };
    state.photoChangedMeanwhile = "https://lh3.googleusercontent.com/a/x";
    const res = await patch({ photoUrl: PNG });
    expect(res.status).toBe(409);
    expect((state.profile as { photoUrl: string }).photoUrl).toBe("https://lh3.googleusercontent.com/a/x");
    expect(state.objects.size).toBe(0);
    expect(state.removed).toHaveLength(1);
  });

  it("DELETE /me deletes the auth user first, then the user's files in both buckets", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    state.objects = new Set([
      "book-covers/user-1/00000000-0000-4000-8000-000000000001.jpg",
      "profile-photos/user-1/00000000-0000-4000-8000-000000000002.jpg",
      "book-covers/other-user/00000000-0000-4000-8000-000000000003.jpg",
    ]);
    expect((await deleteMe(req("/api/v1/me", { method: "DELETE" }))).status).toBe(204);
    expect([...state.objects]).toEqual(["book-covers/other-user/00000000-0000-4000-8000-000000000003.jpg"]);
    expect(state.events).toEqual(["deleteUser:user-1", "remove:book-covers", "remove:profile-photos"]);
  });
});
