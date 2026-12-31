"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError, apiFetch, SESSION_COOKIE } from "./api-client";
import { apiFetchAuthed } from "./api-server";
import type { CreateBatchResponse, FarmerImportResponse } from "./api-types";
import { SESSION_MAX_AGE_SECS } from "./session";

export interface ActionOk<T> {
  ok: true;
  data: T;
}

export interface ActionFailed {
  ok: false;
  error: string;
}

export type ActionResult<T> = ActionOk<T> | ActionFailed;

function failure(error: unknown, fallback: string): ActionFailed {
  return { ok: false, error: error instanceof Error ? error.message : fallback };
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECS,
  };
}

/** Exchange an invite code for a session cookie. */
export async function loginAction(
  email: string,
  code: string,
): Promise<ActionResult<{ email: string }>> {
  try {
    const result = await apiFetch<{
      token: string;
      user: { userId: string; email: string };
    }>("/api/auth/login", {
      method: "POST",
      cache: "no-store",
      body: JSON.stringify({ email: email.trim(), code: code.trim() }),
    });
    const store = await cookies();
    store.set(SESSION_COOKIE, result.token, sessionCookieOptions());
    return { ok: true, data: { email: result.user.email } };
  } catch (error) {
    return failure(error, "Sign-in failed.");
  }
}

/** Clear the session cookie. */
export async function logoutAction(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/sign-in");
}

/** Import farmers from CSV text as the signed-in user. */
export async function importFarmersAction(
  orgId: string,
  csv: string,
): Promise<ActionResult<FarmerImportResponse>> {
  try {
    const data = await apiFetchAuthed<FarmerImportResponse>("/api/farmers/import", {
      method: "POST",
      cache: "no-store",
      body: JSON.stringify({ orgId, csv }),
    });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      redirect("/sign-in");
    }
    return failure(error, "Could not import the CSV file.");
  }
}

export interface CreateBatchInput {
  orgId: string;
  seasonName: string;
  gridCellId: string;
  timezone: string;
  seasonStart: string;
  seasonEnd: string;
  evaluationAt: string;
  thresholdMmX100: number;
  payoutAmountStroops: string;
  premiumStroops: string;
}

/** Create a draft batch as the signed-in org admin. */
export async function createBatchAction(
  input: CreateBatchInput,
): Promise<ActionResult<CreateBatchResponse>> {
  try {
    const data = await apiFetchAuthed<CreateBatchResponse>("/api/batches", {
      method: "POST",
      cache: "no-store",
      body: JSON.stringify(input),
    });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      redirect("/sign-in");
    }
    return failure(error, "Could not create the batch.");
  }
}
