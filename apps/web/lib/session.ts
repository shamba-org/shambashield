import { cookies } from "next/headers";
import { SESSION_COOKIE } from "./api-client";
import { apiFetchAuthed } from "./api-server";

/** Matches the API's 12-hour token lifetime. */
export const SESSION_MAX_AGE_SECS = 12 * 3_600;

export interface WebSession {
  userId: string;
  email: string;
  readOnly?: boolean;
}

/**
 * Server-only session reader. The cookie holds the API session JWT;
 * /auth/me resolves it to the caller, so tampered cookies read as
 * signed out everywhere. Never import this from a client component.
 */
export async function getSession(): Promise<WebSession | null> {
  const store = await cookies();
  if (!store.get(SESSION_COOKIE)?.value) {
    return null;
  }
  try {
    const me = await apiFetchAuthed<{ user: WebSession }>("/api/auth/me", {
      cache: "no-store",
    });
    return me.user;
  } catch {
    return null;
  }
}
