import { beforeEach, describe, expect, it, vi } from "vitest";

const USER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER = "1f8fad5b-d9cb-469f-a165-70867728950e";
const POST_ID = "11111111-1111-4111-8111-111111111111";

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  userId: "",
  tables: {} as Record<string, Row[]>,
  hits: {} as Record<string, number>,
  keys: [] as string[],
  nextId: 0,
}));

// In-memory stand-in for the few Supabase calls the Afterword routes make.
// rate_limit_hit counts per key like the real fixed-window function.
vi.mock("@supabase/supabase-js", () => {
  function query(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    let pendingUpdate: Row | null = null;
    const rows = () => (state.tables[table] || []).filter((r) => filters.every((f) => f(r)));
    // Mimics the "name:data->>name, photo:data->>photoUrl" select on profiles.
    const shape = (r: Row) => {
      if (table !== "profiles") return { ...r, afterword_comments: [{ count: 0 }] };
      const data = (r.data || {}) as Row;
      return { id: r.id, name: data.name ?? null, photo: data.photoUrl ?? null };
    };
    const apply = () => {
      const matched = rows();
      if (pendingUpdate) for (const r of matched) Object.assign(r, pendingUpdate);
      return matched.map(shape);
    };
    const builder = {
      select: () => builder,
      order: () => builder,
      limit: () => builder,
      eq: (key: string, value: unknown) => {
        filters.push((r) => r[key] === value);
        return builder;
      },
      in: (key: string, values: unknown[]) => {
        filters.push((r) => values.includes(r[key]));
        return builder;
      },
      update: (patch: Row) => {
        pendingUpdate = patch;
        return builder;
      },
      maybeSingle: async () => ({ data: apply()[0] ?? null, error: null }),
      insert: (row: Row) => ({
        select: () => ({
          single: async () => {
            const saved = { id: `new-${++state.nextId}`, created_at: "2026-12-09T10:00:00+00:00", updated_at: "2026-12-09T10:00:00+00:00", parent_id: null, ...row };
            (state.tables[table] ||= []).push(saved);
            return { data: shape(saved), error: null };
          },
        }),
      }),
      then: (resolve: (v: unknown) => void) => resolve({ data: apply(), error: null }),
    };
    return builder;
  }
  return {
    createClient: () => ({
      auth: {
        getUser: async (token: string) =>
          token === "good-token"
            ? { data: { user: { id: state.userId } }, error: null }
            : { data: { user: null }, error: { message: "invalid" } },
      },
      from: query,
      rpc: async (name: string, args: Record<string, unknown>) => {
        if (name !== "rate_limit_hit") return { data: null, error: { code: "42883", message: `unexpected ${name}` } };
        const key = String(args.p_key);
        state.keys.push(key);
        state.hits[key] = (state.hits[key] ?? 0) + 1;
        return { data: state.hits[key] > Number(args.p_limit) ? 300 : 0, error: null };
      },
    }),
  };
});

import { POST as createPost } from "../../../app/api/v1/afterword/posts/route";
import { PATCH as editPost } from "../../../app/api/v1/afterword/posts/[id]/route";
import { POST as createComment } from "../../../app/api/v1/afterword/posts/[id]/comments/route";
import { RATE_LIMITS, resetRateLimits } from "../rate-limit";

const book = { key: "/works/OL45883W", title: "The Alchemist", author: "Paulo Coelho", coverId: 12345 };

function req(path: string, method: string, body: unknown, token: string | null = "good-token") {
  return new Request(`http://localhost${path}`, {
    method,
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (body: unknown = { body: "Loved it", book }, token?: string | null) =>
  createPost(req("/api/v1/afterword/posts", "POST", body, token));
const comment = (body: unknown = { body: "Agreed" }) =>
  createComment(req(`/api/v1/afterword/posts/${POST_ID}/comments`, "POST", body), ctx(POST_ID));

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  Object.assign(state, {
    userId: USER,
    tables: {
      profiles: [
        // Never answered the name screen (no namePromptDone): posting still works.
        { id: USER, data: { name: "jane.doe", email: "jane.doe@example.com" } },
        { id: OTHER, data: { name: "   ", email: "sam@example.com" } },
      ],
      afterword_posts: [{ id: POST_ID, user_id: OTHER, body: "Hi", book_key: book.key, book_title: book.title, book_author: book.author, book_cover_id: null }],
      afterword_comments: [],
    },
    hits: {},
    keys: [],
    nextId: 0,
  });
  resetRateLimits();
});

describe("Afterword posting and display names", () => {
  it("needs a valid token", async () => {
    expect((await post(undefined, null)).status).toBe(401);
    expect((await post(undefined, "bad")).status).toBe(401);
  });

  it("lets users post and comment without having answered the name screen", async () => {
    const created = await post();
    expect(created.status).toBe(201);
    expect((await created.json()).post.author).toMatchObject({ id: USER, name: "jane.doe" });

    const replied = await comment();
    expect(replied.status).toBe(201);
    expect((await replied.json()).comment.author.name).toBe("jane.doe");
  });

  it("shows \"Reader\" for an empty name, and never the email", async () => {
    state.userId = OTHER;
    const res = await post();
    const { post: created } = await res.json();
    expect(created.author.name).toBe("Reader");
    expect(JSON.stringify(created)).not.toContain("sam@example.com");
  });
});

describe("Afterword rate limit", () => {
  it("is 20 creations per 10 minutes per user, shared by posts and comments", async () => {
    expect(RATE_LIMITS.afterword).toMatchObject({ name: "afterword", limit: 20, windowMs: 600_000 });
    for (let i = 0; i < 10; i++) expect((await post()).status).toBe(201);
    for (let i = 0; i < 10; i++) expect((await comment()).status).toBe(201);

    const limited = await post();
    expect(limited.status).toBe(429);
    expect((await limited.json()).error).toMatchObject({ code: "rate_limited", message: expect.stringMatching(/5 minutes/) });
    expect((await comment()).status).toBe(429);
    expect(state.keys).toContain(`afterword:${USER}`);
    expect(state.keys).toContain(`write:${USER}`);

    // Another user has their own bucket.
    state.userId = OTHER;
    expect((await post()).status).toBe(201);
  });

  it("does not count invalid bodies", async () => {
    for (let i = 0; i < 25; i++) expect((await post({ body: "", book })).status).toBe(400);
    expect(state.hits[`afterword:${USER}`]).toBeUndefined();
    expect((await post()).status).toBe(201);
  });

  it("does not apply to edits", async () => {
    state.tables.afterword_posts.push({ id: "22222222-2222-4222-8222-222222222222", user_id: USER, body: "Mine", book_key: book.key, book_title: book.title, book_author: book.author, book_cover_id: null });
    state.hits[`afterword:${USER}`] = 20;
    const res = await editPost(
      req("/api/v1/afterword/posts/22222222-2222-4222-8222-222222222222", "PATCH", { body: "Edited" }),
      ctx("22222222-2222-4222-8222-222222222222"),
    );
    expect(res.status).toBe(200);
    expect(state.keys).not.toContain(`afterword:${USER}`);
  });
});
