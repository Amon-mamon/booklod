import type {
  AfterwordBook,
  AfterwordComment,
  AfterwordFeedPage,
  AfterwordPost,
  AfterwordThread,
  AdminPlan,
  AdminReport,
  AdminReportList,
  AdminUserDetail,
  AdminUserSummary,
  AppSettings,
  Plan,
  PostReportInput,
  BookEdition,
  BookInput,
  BookRecord,
  BookSearchResult,
  BooklodProfile,
  LibrarySnapshot,
  ProfilePatch,
  ReadingDigest,
  Recap,
  ReportFilter,
  ReportInput,
  ReportStatus,
  SharedShelf,
} from "@/types/booklod";
import { apiDownload, apiRequest } from "./client";

// One function per API endpoint. See book-app/app/api/v1 for the server side.

export const profileApi = {
  get: () =>
    apiRequest<{ user: { id: string; email: string }; profile: BooklodProfile; isAdmin?: boolean }>("GET", "/me"),
  update: (patch: ProfilePatch) => apiRequest<{ profile: BooklodProfile }>("PATCH", "/me", { body: patch }),
  deleteData: () => apiRequest<void>("DELETE", "/me"),
};

export const libraryApi = {
  list: () => apiRequest<LibrarySnapshot>("GET", "/library"),
  get: (id: string) => apiRequest<{ book: BookRecord; revision: number }>("GET", `/library/books/${encodeURIComponent(id)}`),
  create: (book: BookInput) => apiRequest<{ book: BookRecord; revision: number }>("POST", "/library/books", { body: { book } }),
  update: (id: string, book: BookInput) =>
    apiRequest<{ book: BookRecord; revision: number }>("PUT", `/library/books/${encodeURIComponent(id)}`, { body: { book } }),
  remove: (id: string) => apiRequest<{ revision: number }>("DELETE", `/library/books/${encodeURIComponent(id)}`),
};

export const digestApi = {
  get: (year?: number) => apiRequest<ReadingDigest>("GET", "/digest", { query: { year } }),
};

/** The user's time zone, so the recap ends on their today and not the server's. */
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;

export const recapApi = {
  get: () => apiRequest<Recap>("GET", "/recap", { query: { tz: timeZone() } }),
  /** One finished 1080x1920 PNG. Takes the server a few seconds. */
  slide: (index: number, signal: AbortSignal) => apiDownload(`/recap/slides/${index}`, { query: { tz: timeZone() }, signal }),
};

export const shareApi = {
  publish: () => apiRequest<{ profile: BooklodProfile }>("POST", "/share"),
  stop: () => apiRequest<{ profile: BooklodProfile }>("DELETE", "/share"),
  view: (code: string) =>
    apiRequest<{ shelf: SharedShelf }>("GET", `/shared-shelves/${encodeURIComponent(code)}`, { auth: false }),
};

export const booksApi = {
  search: (title: string) => apiRequest<{ results: BookSearchResult[] }>("GET", "/books/search", { query: { title } }),
  editions: (workKey: string) => apiRequest<{ editions: BookEdition[] }>("GET", "/books/editions", { query: { workKey } }),
  /** Title-or-author search for picking the book a post is about. */
  works: (q: string) => apiRequest<{ results: AfterwordBook[] }>("GET", "/books/works", { query: { q } }),
};

export const afterwordApi = {
  feed: (cursor?: string) => apiRequest<AfterwordFeedPage>("GET", "/afterword/posts", { query: { cursor } }),
  post: (id: string) =>
    apiRequest<{ post: AfterwordPost; comments: AfterwordThread[] }>("GET", `/afterword/posts/${encodeURIComponent(id)}`),
  createPost: (body: string, book: AfterwordBook) =>
    apiRequest<{ post: AfterwordPost }>("POST", "/afterword/posts", { body: { body, book } }),
  updatePost: (id: string, body: string) =>
    apiRequest<{ post: AfterwordPost }>("PATCH", `/afterword/posts/${encodeURIComponent(id)}`, { body: { body } }),
  deletePost: (id: string) => apiRequest<void>("DELETE", `/afterword/posts/${encodeURIComponent(id)}`),
  addComment: (postId: string, body: string, parentId?: string | null) =>
    apiRequest<{ comment: AfterwordComment }>("POST", `/afterword/posts/${encodeURIComponent(postId)}/comments`, {
      body: { body, parentId: parentId || undefined },
    }),
  updateComment: (id: string, body: string) =>
    apiRequest<{ comment: AfterwordComment }>("PATCH", `/afterword/comments/${encodeURIComponent(id)}`, { body: { body } }),
  deleteComment: (id: string) => apiRequest<void>("DELETE", `/afterword/comments/${encodeURIComponent(id)}`),
};

export const billingApi = {
  /** Server re-reads purchases from RevenueCat. Call after purchase, restore, and on app start. */
  sync: () => apiRequest<{ profile: BooklodProfile }>("POST", "/billing/sync"),
};

export const reportsApi = {
  send: (report: ReportInput | PostReportInput) => apiRequest<{ report: { id: string; createdAt: string } }>("POST", "/reports", { body: { report } }),
};

export const catalogApi = {
  plans: () => apiRequest<{ plans: Plan[] }>("GET", "/plans", { auth: false }),
  settings: () => apiRequest<{ settings: AppSettings }>("GET", "/settings", { auth: false }),
};

// Admin endpoints. The server checks public.admins on every call; hiding the
// screens in the app is only for convenience.
export const adminApi = {
  listUsers: (search: string, limit: number, offset: number) =>
    apiRequest<{ users: AdminUserSummary[]; total: number }>("GET", "/admin/users", { query: { search, limit, offset } }),
  getUser: (id: string) => apiRequest<{ user: AdminUserDetail }>("GET", `/admin/users/${encodeURIComponent(id)}`),
  createUser: (body: { email: string; password?: string; name?: string; planId?: string }) =>
    apiRequest<{ user: AdminUserDetail }>("POST", "/admin/users", { body }),
  updateUser: (id: string, body: Record<string, unknown>) =>
    apiRequest<{ user: AdminUserDetail }>("PATCH", `/admin/users/${encodeURIComponent(id)}`, { body }),
  deleteUser: (id: string) => apiRequest<void>("DELETE", `/admin/users/${encodeURIComponent(id)}`),

  listPlans: () => apiRequest<{ plans: AdminPlan[] }>("GET", "/admin/plans"),
  createPlan: (body: Record<string, unknown>) => apiRequest<{ plan: AdminPlan }>("POST", "/admin/plans", { body }),
  updatePlan: (id: string, body: Record<string, unknown>) =>
    apiRequest<{ plan: AdminPlan }>("PATCH", `/admin/plans/${encodeURIComponent(id)}`, { body }),
  deletePlan: (id: string) => apiRequest<void>("DELETE", `/admin/plans/${encodeURIComponent(id)}`),

  listReports: (status: ReportFilter, limit: number, offset: number) =>
    apiRequest<AdminReportList>("GET", "/admin/reports", { query: { status, limit, offset } }),
  setReportStatus: (id: string, status: ReportStatus) =>
    apiRequest<{ report: AdminReport }>("PATCH", `/admin/reports/${encodeURIComponent(id)}`, { body: { status } }),

  getSettings: () => apiRequest<{ settings: AppSettings }>("GET", "/admin/settings"),
  updateSettings: (body: Partial<AppSettings>) => apiRequest<{ settings: AppSettings }>("PATCH", "/admin/settings", { body }),
};
