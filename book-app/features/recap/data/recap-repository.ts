import { ApiRequestError, apiFetch, apiFetchBlob } from "../../shared/api-client";
import type { Recap } from "../types";

/** The user's time zone, so the recap ends on their today and not the server's. */
function timeZoneQuery(): string {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return timeZone ? `?tz=${encodeURIComponent(timeZone)}` : "";
}

export function loadRecap(): Promise<Recap> {
  return apiFetch<Recap>(`/api/v1/recap${timeZoneQuery()}`);
}

/** One finished 1080x1920 PNG. An <img> can't send the access token, so it's fetched here. */
export function loadRecapSlide(index: number, signal: AbortSignal): Promise<Blob> {
  return apiFetchBlob(`/api/v1/recap/slides/${index}${timeZoneQuery()}`, { signal });
}

/** The API's own message, or a readable one when the request never got there. */
export function recapErrorMessage(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : "Can't reach Booklod. Check your connection and try again.";
}
