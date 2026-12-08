import { getSupabaseClient } from "../../lib/supabase/client";

/**
 * Error thrown for a failed /api/v1 call. It is still an `Error` whose
 * `message` is the API's `error.message`, so existing callers keep working;
 * `status` and `code` let the UI branch (e.g. "read_only", "book_limit_reached").
 */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

/** Error codes that mean "the plan doesn't allow this": show the upgrade prompt. */
export const PLAN_LIMIT_CODES = ["read_only", "book_limit_reached"] as const;
export type PlanLimitCode = (typeof PLAN_LIMIT_CODES)[number];

export function planLimitCode(error: unknown): PlanLimitCode | null {
  if (!(error instanceof ApiRequestError)) return null;
  return (PLAN_LIMIT_CODES as readonly string[]).includes(error.code) ? (error.code as PlanLimitCode) : null;
}

/** Sends the request and turns a failed response into an ApiRequestError. */
async function request(path: string, init: RequestInit, token: string | null): Promise<Response> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (response.ok) return response;

  const body = (await response.json().catch(() => null)) as { error?: { message?: unknown; code?: unknown } } | null;
  const message = typeof body?.error?.message === "string" && body.error.message ? body.error.message : `Request failed (${response.status}).`;
  const code = typeof body?.error?.code === "string" ? body.error.code : "unknown";
  throw new ApiRequestError(message, response.status, code);
}

async function send<T>(path: string, init: RequestInit, token: string | null): Promise<T> {
  const response = await request(path, init, token);
  if (response.status === 204) return undefined as T;
  return (await response.json().catch(() => null)) as T;
}

async function accessToken(): Promise<string> {
  const { data } = await getSupabaseClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiRequestError("Your session has expired. Please sign in again.", 401, "unauthorized");
  return token;
}

/** Calls this app's /api/v1 with the signed-in user's access token. */
export async function apiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  return send<T>(path, init, await accessToken());
}

/** Same as apiFetch, for endpoints that answer with a file (e.g. a recap image). */
export async function apiFetchBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  return (await request(path, init, await accessToken())).blob();
}

/** Calls a public /api/v1 endpoint (plans, settings) without a session. */
export async function publicApiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  return send<T>(path, init, null);
}
