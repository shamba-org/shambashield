import { cookies } from "next/headers";
import { apiFetch, SESSION_COOKIE, type ApiFetchOptions } from "./api-client";

/**
 * Server-only API client. Forwards the session cookie as the Bearer
 * token so server components and actions authenticate to the API.
 * Never import this file from a client component.
 */
export async function apiFetchAuthed<T>(
  path: string,
  init?: ApiFetchOptions,
): Promise<T> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  return apiFetch<T>(path, { ...init, authToken: token });
}
