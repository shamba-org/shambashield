"use server";

import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError, apiFetch, SESSION_COOKIE } from "./api-client";
import { apiFetchAuthed } from "./api-server";
import type { CreateBatchResponse, DiscardBatchResponse, FarmerImportResponse } from "./api-types";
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

/** Open the shared public demo account without an invite code. */
export async function demoLoginAction(): Promise<ActionResult<{ email: string }>> {
  try {
    const result = await apiFetch<{
      token: string;
      user: { userId: string; email: string };
    }>("/api/auth/demo", {
      method: "POST",
      cache: "no-store",
    });
    const store = await cookies();
    store.set(SESSION_COOKIE, result.token, sessionCookieOptions());
    return { ok: true, data: { email: result.user.email } };
  } catch (error) {
    return failure(error, "Demo sign-in is not available right now.");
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

/** Discard a local draft batch as the signed-in org admin. */
export async function discardBatchAction(
  batchId: string,
): Promise<ActionResult<DiscardBatchResponse>> {
  try {
    const data = await apiFetchAuthed<DiscardBatchResponse>(
      `/api/batches/${encodeURIComponent(batchId)}`,
      { method: "DELETE", cache: "no-store" },
    );
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      redirect("/sign-in");
    }
    return failure(error, "Could not discard the draft batch.");
  }
}

export interface PrepareResult {
  functionName: string;
  unsignedXdr: string;
}

export interface ConfirmResult {
  txHash: string;
  ledger: number;
}

function authedOrRedirect(error: unknown): void {
  if (error instanceof ApiError && error.status === 401) {
    redirect("/sign-in");
  }
}

/** Prepare the cooperative-signed batch registration envelope. */
export async function prepareBatchAction(
  batchId: string,
  sourcePublicKey: string,
): Promise<ActionResult<PrepareResult>> {
  try {
    const data = await apiFetchAuthed<PrepareResult>(
      `/api/batches/${encodeURIComponent(batchId)}/prepare`,
      {
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ sourcePublicKey }),
      },
    );
    return { ok: true, data };
  } catch (error) {
    authedOrRedirect(error);
    return failure(error, "Could not prepare the registration.");
  }
}

/** Submit the wallet-signed batch registration envelope. */
export async function confirmBatchAction(
  batchId: string,
  signedXdr: string,
): Promise<ActionResult<ConfirmResult>> {
  try {
    const data = await apiFetchAuthed<ConfirmResult>(
      `/api/batches/${encodeURIComponent(batchId)}/confirm`,
      {
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ signedXdr }),
      },
    );
    return { ok: true, data };
  } catch (error) {
    authedOrRedirect(error);
    return failure(error, "Could not submit the registration.");
  }
}

/** Prepare the cooperative-signed challenge envelope from reason text. */
export async function prepareChallengeAction(
  batchId: string,
  sourcePublicKey: string,
  reasonText: string,
): Promise<ActionResult<PrepareResult & { reasonHash: string }>> {
  const reasonHash = createHash("sha256").update(reasonText.trim(), "utf8").digest("hex");
  try {
    const data = await apiFetchAuthed<PrepareResult>(
      `/api/batches/${encodeURIComponent(batchId)}/challenge/prepare`,
      {
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ sourcePublicKey, reasonHash }),
      },
    );
    return { ok: true, data: { ...data, reasonHash } };
  } catch (error) {
    authedOrRedirect(error);
    return failure(error, "Could not prepare the challenge.");
  }
}

/** Submit the wallet-signed challenge envelope. */
export async function confirmChallengeAction(
  batchId: string,
  signedXdr: string,
): Promise<ActionResult<ConfirmResult>> {
  try {
    const data = await apiFetchAuthed<ConfirmResult>(
      `/api/batches/${encodeURIComponent(batchId)}/challenge/confirm`,
      {
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ signedXdr }),
      },
    );
    return { ok: true, data };
  } catch (error) {
    authedOrRedirect(error);
    return failure(error, "Could not submit the challenge.");
  }
}

/** Prepare the admin-signed resolve envelope from evidence text. */
export async function prepareResolveAction(
  batchId: string,
  sourcePublicKey: string,
  triggered: boolean,
  evidenceText: string,
): Promise<ActionResult<PrepareResult & { evidenceHash: string }>> {
  const evidenceHash = createHash("sha256").update(evidenceText.trim(), "utf8").digest("hex");
  try {
    const data = await apiFetchAuthed<PrepareResult>(
      `/api/batches/${encodeURIComponent(batchId)}/resolve/prepare`,
      {
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ sourcePublicKey, triggered, evidenceHash }),
      },
    );
    return { ok: true, data: { ...data, evidenceHash } };
  } catch (error) {
    authedOrRedirect(error);
    return failure(error, "Could not prepare the resolution.");
  }
}

/** Submit the admin-signed resolve envelope. */
export async function confirmResolveAction(
  batchId: string,
  signedXdr: string,
): Promise<ActionResult<ConfirmResult>> {
  try {
    const data = await apiFetchAuthed<ConfirmResult>(
      `/api/batches/${encodeURIComponent(batchId)}/resolve/confirm`,
      {
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ signedXdr }),
      },
    );
    return { ok: true, data };
  } catch (error) {
    authedOrRedirect(error);
    return failure(error, "Could not submit the resolution.");
  }
}
