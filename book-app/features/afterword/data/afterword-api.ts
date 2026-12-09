import { apiFetch } from "../../shared/api-client";
import type {
  AfterwordBook,
  AfterwordComment,
  AfterwordFeedPage,
  AfterwordPost,
  AfterwordThread,
} from "../../shared/types";

// Thin wrappers over /api/v1/afterword (see app/api/v1/afterword).

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });
const enc = encodeURIComponent;

export const afterwordApi = {
  feed: (cursor?: string | null) =>
    apiFetch<AfterwordFeedPage>(`/api/v1/afterword/posts${cursor ? `?cursor=${enc(cursor)}` : ""}`),
  post: (id: string) =>
    apiFetch<{ post: AfterwordPost; comments: AfterwordThread[] }>(`/api/v1/afterword/posts/${enc(id)}`),
  createPost: (body: string, book: AfterwordBook) =>
    apiFetch<{ post: AfterwordPost }>("/api/v1/afterword/posts", { method: "POST", ...json({ body, book }) }),
  updatePost: (id: string, body: string) =>
    apiFetch<{ post: AfterwordPost }>(`/api/v1/afterword/posts/${enc(id)}`, { method: "PATCH", ...json({ body }) }),
  deletePost: (id: string) => apiFetch<void>(`/api/v1/afterword/posts/${enc(id)}`, { method: "DELETE" }),
  addComment: (postId: string, body: string, parentId?: string | null) =>
    apiFetch<{ comment: AfterwordComment }>(`/api/v1/afterword/posts/${enc(postId)}/comments`, {
      method: "POST",
      ...json({ body, parentId: parentId || undefined }),
    }),
  updateComment: (id: string, body: string) =>
    apiFetch<{ comment: AfterwordComment }>(`/api/v1/afterword/comments/${enc(id)}`, { method: "PATCH", ...json({ body }) }),
  deleteComment: (id: string) => apiFetch<void>(`/api/v1/afterword/comments/${enc(id)}`, { method: "DELETE" }),
  searchWorks: (q: string, signal?: AbortSignal) =>
    apiFetch<{ results: AfterwordBook[] }>(`/api/v1/books/works?q=${enc(q)}`, { signal }),
};
