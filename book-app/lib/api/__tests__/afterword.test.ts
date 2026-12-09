import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { avatarUrl, createComment, decodeCursor, encodeCursor } from "../services/afterword";
import {
  parseAfterwordComment,
  parseAfterwordPost,
  parseAfterwordPostPatch,
} from "../validation";

const book = { key: "/works/OL45883W", title: "The Alchemist", author: "Paulo Coelho", coverId: 12345 };

describe("parseAfterwordPost", () => {
  it("requires thoughts and a book", () => {
    expect(parseAfterwordPost({ body: "  Loved it ", book })).toEqual({ body: "Loved it", book });
    expect(() => parseAfterwordPost({ body: "   ", book })).toThrow(/thoughts/i);
    expect(() => parseAfterwordPost({ body: "Hi" })).toThrow(/book/i);
  });

  it("only accepts Open Library work keys and numeric cover ids", () => {
    expect(() => parseAfterwordPost({ body: "x", book: { ...book, key: "/books/OL1M" } })).toThrow(/key/);
    expect(() => parseAfterwordPost({ body: "x", book: { ...book, coverId: "https://evil.example/p.gif" } })).toThrow(/coverId/);
    expect(parseAfterwordPost({ body: "x", book: { ...book, coverId: null } }).book.coverId).toBeNull();
  });

  it("caps the post length", () => {
    expect(() => parseAfterwordPostPatch({ body: "a".repeat(4001) })).toThrow(/4000/);
  });
});

describe("parseAfterwordComment", () => {
  it("treats parentId as a reply and validates it", () => {
    expect(parseAfterwordComment({ body: "Nice" })).toEqual({ body: "Nice", parentId: null });
    const parentId = "6f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f";
    expect(parseAfterwordComment({ body: "Agreed", parentId })).toEqual({ body: "Agreed", parentId });
    expect(() => parseAfterwordComment({ body: "x", parentId: "1) or 1=1" })).toThrow(/parentId/);
    expect(() => parseAfterwordComment({ body: "" })).toThrow(/comment/i);
  });
});

describe("feed cursor", () => {
  it("round-trips and rejects tampered values", () => {
    const row = { created_at: "2026-12-09T13:00:00.123456+00:00", id: "6f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f" };
    expect(decodeCursor(encodeCursor(row))).toEqual({ createdAt: row.created_at, id: row.id });
    const evil = Buffer.from(`2026-12-09T13:00:00Z),id.gt.0|${row.id}`).toString("base64url");
    expect(() => decodeCursor(evil)).toThrow(/cursor/);
  });
});

describe("avatarUrl", () => {
  it("passes https photos through and versions data URLs", () => {
    expect(avatarUrl("u1", "https://lh3.googleusercontent.com/a")).toBe("https://lh3.googleusercontent.com/a");
    expect(avatarUrl("u1", "data:image/jpeg;base64,AAA")).toMatch(/^\/api\/v1\/afterword\/avatars\/u1\?v=[0-9a-f]{12}$/);
    expect(avatarUrl("u1", "")).toBe("");
  });
});

// Minimal in-memory stand-in for the few Supabase calls createComment makes.
function fakeDb(tables: Record<string, Record<string, unknown>[]>) {
  const inserted: Record<string, unknown>[] = [];
  const db = {
    from(table: string) {
      const filters: [string, unknown][] = [];
      const rows = () => (tables[table] || []).filter((r) => filters.every(([k, v]) => r[k] === v));
      const builder = {
        select: () => builder,
        eq: (key: string, value: unknown) => {
          filters.push([key, value]);
          return builder;
        },
        in: () => builder,
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        insert: (row: Record<string, unknown>) => {
          const saved = { id: "new", created_at: "t", updated_at: "t", ...row };
          inserted.push(saved);
          return { select: () => ({ single: async () => ({ data: saved, error: null }) }) };
        },
        then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
      };
      return builder;
    },
  };
  return { db: db as unknown as SupabaseClient, inserted };
}

describe("createComment two-level rule", () => {
  const POST = "11111111-1111-4111-8111-111111111111";
  const OTHER_POST = "22222222-2222-4222-8222-222222222222";
  const COMMENT = "33333333-3333-4333-8333-333333333333";
  const REPLY = "44444444-4444-4444-8444-444444444444";
  const tables = {
    afterword_posts: [{ id: POST, user_id: "alex" }, { id: OTHER_POST, user_id: "sam" }],
    afterword_comments: [
      { id: COMMENT, post_id: POST, parent_id: null, user_id: "maria", body: "c" },
      { id: REPLY, post_id: POST, parent_id: COMMENT, user_id: "alex", body: "r" },
    ],
  };

  it("allows comments and replies to comments", async () => {
    const { db, inserted } = fakeDb(tables);
    await createComment(db, "john", POST, { body: "Comment", parentId: null });
    await createComment(db, "john", POST, { body: "Reply", parentId: COMMENT });
    expect(inserted.map((r) => r.parent_id)).toEqual([null, COMMENT]);
  });

  it("rejects a reply to a reply and replies across posts", async () => {
    const { db, inserted } = fakeDb(tables);
    await expect(createComment(db, "john", POST, { body: "x", parentId: REPLY })).rejects.toThrow(/not to other replies/);
    await expect(createComment(db, "john", OTHER_POST, { body: "x", parentId: COMMENT })).rejects.toThrow(/different post/);
    expect(inserted).toHaveLength(0);
  });
});
