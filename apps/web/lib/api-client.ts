const PUBLIC_API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
const SERVER_API_BASE_URL = (process.env.API_INTERNAL_URL ?? "http://localhost:3001").replace(/\/$/, "");

/** httpOnly cookie holding the API session JWT. */
export const SESSION_COOKIE = "shambashield_session";

function apiBaseUrl(): string {
  return typeof window === "undefined" ? SERVER_API_BASE_URL : PUBLIC_API_BASE_URL;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;

  constructor(status: number, code: string, message: string, requestId: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

interface ApiErrorBody {
  error?: {
    code?: unknown;
    message?: unknown;
    requestId?: unknown;
  };
}

function readErrorBody(value: unknown): ApiErrorBody {
  return typeof value === "object" && value !== null ? (value as ApiErrorBody) : {};
}

export interface ApiFetchOptions extends RequestInit {
  /** Bearer session token. Server code injects it from the session cookie. */
  authToken?: string;
}

/** Call the ShambaShield API. The web app never touches the database directly. */
export async function apiFetch<T>(path: string, init?: ApiFetchOptions): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Accept", "application/json");
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (init?.authToken) {
    headers.set("Authorization", `Bearer ${init.authToken}`);
  }

  const response = await fetch(`${apiBaseUrl()}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const error = readErrorBody(payload).error;
    const code = typeof error?.code === "string" ? error.code : "HTTP_ERROR";
    const message =
      typeof error?.message === "string"
        ? error.message
        : `Request failed with status ${response.status}.`;
    const requestId = typeof error?.requestId === "string" ? error.requestId : "unknown";
    throw new ApiError(response.status, code, message, requestId);
  }

  return (await response.json()) as T;
}
