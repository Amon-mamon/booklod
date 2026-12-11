import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "0123456789abcdef0123456789abcdef";

const state = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], reads: [] as string[], filters: {} as Record<string, unknown> }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: async () => ({ data: 0, error: null }),
    from: (table: string) => {
      state.reads.push(table);
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          state.filters[column] = value;
          return query;
        },
        order: () => query,
        limit: async (n: number) => ({ data: state.rows.slice(0, n), error: null }),
      };
      return query;
    },
  }),
}));

import * as route from "../../../app/api/v1/automation/flagged-posts/route";

const call = (auth: string | null) =>
  route.GET(
    new Request("http://localhost/api/v1/automation/flagged-posts", { headers: auth === null ? {} : { Authorization: auth } }),
  );

describe("GET /automation/flagged-posts", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
    vi.stubEnv("AUTOMATION_SECRET", SECRET);
    state.reads = [];
    state.filters = {};
    state.rows = [
      {
        id: "flag-1",
        post_id: "post-1",
        user_id: "reader-1",
        message: "Spam or advertising",
        created_at: "2026-12-10T00:00:00+00:00",
        post: { book_title: "Dune", body: "x".repeat(400), user_id: "writer-1" },
      },
    ];
  });
  afterEach(() => vi.unstubAllEnvs());

  it("answers 503 when the key is missing or too short", async () => {
    for (const secret of [undefined, "", "short"]) {
      vi.stubEnv("AUTOMATION_SECRET", secret);
      expect((await call(`Bearer ${secret ?? ""}`)).status).toBe(503);
    }
    expect(state.reads).toEqual([]);
  });

  it("answers 401 without the right key", async () => {
    for (const auth of [null, "Bearer wrong", `Bearer ${SECRET}x`, SECRET, `bearer ${SECRET}`]) {
      expect((await call(auth)).status).toBe(401);
    }
    expect(state.reads).toEqual([]);
  });

  it("returns only the expected fields of open post reports", async () => {
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      flags: [
        {
          id: "flag-1",
          postId: "post-1",
          reason: "Spam or advertising",
          createdAt: "2026-12-10T00:00:00+00:00",
          bookTitle: "Dune",
          excerpt: "x".repeat(300),
        },
      ],
    });
    expect(state.filters).toEqual({ kind: "post", status: "open" });
  });

  it("only answers GET", () => {
    expect(Object.keys(route)).toEqual(["GET"]);
  });
});
