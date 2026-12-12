import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../auth", () => ({ createServiceClient: vi.fn(async () => ({})) }));
vi.mock("../services/afterword", () => ({
  listPosts: vi.fn(async () => ({
    posts: [
      {
        id: "p1",
        body: "The sea was calm.",
        createdAt: "2026-01-16T09:00:00.000Z",
        updatedAt: "2026-01-16T09:00:00.000Z",
        book: { key: "b1", title: "Dune", author: "Frank Herbert", coverId: null },
        author: { id: "u1", name: "Ada", photoUrl: "" },
        commentCount: 2,
        isMine: false,
      },
    ],
    nextCursor: null,
  })),
}));

import { GET } from "../../../app/api/automation/share-the-newest-afterword-posts/route";

describe("GET /api/automation/share-the-newest-afterword-posts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the data", async () => {
    vi.stubEnv("AUTOMATION_SECRET", "a".repeat(32));
    const url = "http://localhost/api/automation/share-the-newest-afterword-posts";
    const response = await GET(new Request(url, { headers: { authorization: `Bearer ${"a".repeat(32)}` } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [
        {
          postText: "The sea was calm.",
          bookTitle: "Dune",
          authorName: "Ada",
          commentCount: 2,
          createdAt: "2026-01-16T09:00:00.000Z",
        },
      ],
    });
  });
});
