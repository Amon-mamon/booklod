import { env } from "@/config/env";
import { supabase } from "@/lib/supabase";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface RequestOptions {
  body?: unknown;
  auth?: boolean;
  query?: Record<string, string | number | undefined>;
}

async function accessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiRequestError(401, "unauthorized", "Please sign in again.");
  return token;
}

const NETWORK_MESSAGE = "Can't reach Booklod. Check your connection and try again.";

function apiUrl(path: string, query: RequestOptions["query"]): string {
  const url = new URL(`${env.apiUrl}/api/v1${path}`);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** Sends the request and turns a failed response into an ApiRequestError. */
async function send(url: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiRequestError(0, "network_error", NETWORK_MESSAGE);
  }
  if (response.ok) return response;

  const payload = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  throw new ApiRequestError(
    response.status,
    payload?.error?.code || "http_error",
    payload?.error?.message || `Request failed (${response.status}).`,
  );
}

/** Thin fetch wrapper for the Booklod API (book-app/app/api/v1). */
export async function apiRequest<T>(method: Method, path: string, options: RequestOptions = {}): Promise<T> {
  const { body, auth = true, query } = options;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) headers.Authorization = `Bearer ${await accessToken()}`;

  const response = await send(apiUrl(path, query), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;

  const payload = (await response.json().catch(() => null)) as T | null;
  if (payload === null) {
    throw new ApiRequestError(response.status, "invalid_response", "Booklod sent an unexpected response. Please try again.");
  }
  return payload;
}

/** GET for endpoints that answer with a file (e.g. a recap image). */
export async function apiDownload(
  path: string,
  { query, signal }: Pick<RequestOptions, "query"> & { signal?: AbortSignal } = {},
): Promise<Uint8Array> {
  const headers = { Authorization: `Bearer ${await accessToken()}` };
  const response = await send(apiUrl(path, query), { headers, signal });
  try {
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    // The connection dropped halfway.
    throw new ApiRequestError(0, "network_error", NETWORK_MESSAGE);
  }
}

export function errorMessage(error: unknown, fallback = "Something went wrong."): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
