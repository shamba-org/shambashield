"use client";

/**
 * Minimal Freighter wallet binding. Freighter injects
 * `window.freighterApi`; no wallet SDK dependency is needed.
 * Response shapes differ across Freighter versions, so every
 * field is read defensively at runtime.
 */

interface FreighterApi {
  isConnected?: () => Promise<unknown>;
  requestAccess?: () => Promise<unknown>;
  getAddress?: () => Promise<unknown>;
  signTransaction?: (xdr: string, options?: Record<string, unknown>) => Promise<unknown>;
}

declare global {
  interface Window {
    freighterApi?: FreighterApi;
  }
}

export type FreighterSignError =
  | "NOT_INSTALLED"
  | "NOT_AUTHORIZED"
  | "REJECTED"
  | "SIGN_FAILED";

export type FreighterSignResult =
  | { ok: true; signedXdr: string; signerAddress: string }
  | { ok: false; error: FreighterSignError; detail: string };

function readString(value: unknown, key: string): string | null {
  if (typeof value === "object" && value !== null && key in value) {
    const entry = (value as Record<string, unknown>)[key];
    return typeof entry === "string" ? entry : null;
  }
  return null;
}

function readError(value: unknown): string | null {
  if (typeof value === "string") {
    return value;
  }
  return readString(value, "error") ?? readString(value, "message");
}

/**
 * Sign an unsigned envelope in Freighter. Requests access first so
 * the signer address is known before the signature prompt.
 */
export async function signWithFreighter(
  unsignedXdr: string,
  networkPassphrase: string,
  freighterNetwork: string,
): Promise<FreighterSignResult> {
  const freighter = typeof window === "undefined" ? undefined : window.freighterApi;
  if (!freighter?.signTransaction) {
    return {
      ok: false,
      error: "NOT_INSTALLED",
      detail: "Freighter is not installed. Paste a signed envelope instead.",
    };
  }

  let address = "";
  try {
    if (freighter.requestAccess) {
      const access = await freighter.requestAccess();
      const accessError = readError(access);
      if (accessError) {
        return { ok: false, error: "NOT_AUTHORIZED", detail: accessError };
      }
      address = readString(access, "address") ?? "";
    }
    if (!address && freighter.getAddress) {
      const found = await freighter.getAddress();
      address = readString(found, "address") ?? "";
    }
  } catch (error) {
    return {
      ok: false,
      error: "NOT_AUTHORIZED",
      detail: error instanceof Error ? error.message : "Wallet access was not granted.",
    };
  }

  try {
    const signed = await freighter.signTransaction(unsignedXdr, {
      networkPassphrase,
      network: freighterNetwork,
      ...(address ? { address } : {}),
    });
    if (typeof signed === "string" && signed.length > 0) {
      return { ok: true, signedXdr: signed, signerAddress: address };
    }
    const signedXdr =
      readString(signed, "signedTxXdr") ?? readString(signed, "signedTx");
    if (signedXdr) {
      return {
        ok: true,
        signedXdr,
        signerAddress: readString(signed, "signerAddress") ?? address,
      };
    }
    const failure = readError(signed) ?? "The wallet did not return a signed envelope.";
    const rejected = /reject|cancel|denied|dismiss/i.test(failure);
    return { ok: false, error: rejected ? "REJECTED" : "SIGN_FAILED", detail: failure };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Signing failed.";
    const rejected = /reject|cancel|denied|dismiss/i.test(detail);
    return { ok: false, error: rejected ? "REJECTED" : "SIGN_FAILED", detail };
  }
}
