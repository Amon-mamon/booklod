import { redirectErrorCode } from "./auth-errors";

const ERROR_PARAMS = ["error", "error_code", "error_description"];

/** Supabase puts redirect errors in the query string, the hash, or both. Only the code is used, never the text. */
export function readRedirectError(href: string): string {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const read = (name: string) => url.searchParams.get(name) || hash.get(name);
  return redirectErrorCode({ error: read("error"), error_code: read("error_code") });
}

export function withoutRedirectError(href: string): string {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  if (ERROR_PARAMS.some((name) => hash.has(name))) url.hash = "";
  ERROR_PARAMS.forEach((name) => url.searchParams.delete(name));
  return url.toString();
}

export function clearRedirectError() {
  // `null` state: Next.js then updates its own idea of the URL too.
  window.history.replaceState(null, "", withoutRedirectError(window.location.href));
}
