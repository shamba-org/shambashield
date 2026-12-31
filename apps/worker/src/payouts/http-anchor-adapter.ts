import { createHmac, timingSafeEqual } from "node:crypto";
import type { StellarNetwork } from "@shambashield/stellar";
import { z } from "zod";
import { mapAnchorStatus } from "./status.ts";
import type {
  AnchorAdapter,
  AnchorWebhookInput,
  CashoutInput,
  CashoutResult,
} from "./anchor-adapter.ts";

const DEFAULT_TIMEOUT_MS = 10_000;
const WEBHOOK_TOLERANCE_SECS = 300;
const HEX64 = /^[0-9a-fA-F]{64}$/;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

const cashoutResponseSchema = z.object({
  externalId: z.string().trim().min(1),
  status: z.string().trim().min(1),
});

export interface HttpAnchorAdapterOptions {
  provider: string;
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
  network: StellarNetwork;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  /** Clock for webhook timestamp checks. Returns Unix milliseconds. */
  now?: () => number;
}

/**
 * Validate the anchor base URL and return it parsed.
 * Mainnet is refused. Plain HTTP is allowed only on a loopback address.
 */
export function parseAnchorBaseUrl(rawUrl: string, network: StellarNetwork): URL {
  if (network !== "local" && network !== "testnet") {
    throw new Error("Anchor adapter supports Stellar local and Testnet only.");
  }
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("ANCHOR_BASE_URL is not a valid URL.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("ANCHOR_BASE_URL must use https or http.");
  }
  if (url.username !== "" || url.password !== "") {
    throw new Error("ANCHOR_BASE_URL must not include credentials.");
  }
  if (url.protocol === "http:" && !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error("ANCHOR_BASE_URL must use https unless it is a loopback address.");
  }
  return url;
}

function endpointUrl(base: URL, path: string): string {
  const root = new URL(base.toString());
  if (!root.pathname.endsWith("/")) {
    root.pathname = `${root.pathname}/`;
  }
  return new URL(path, root).toString();
}

async function readCashoutResponse(
  response: Response,
  action: string,
): Promise<{ externalId: string; status: string }> {
  if (!response.ok) {
    throw new Error(`anchor ${action} returned HTTP ${response.status}.`);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error(`anchor ${action} returned invalid JSON.`);
  }
  const parsed = cashoutResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new Error(`anchor ${action} returned an invalid cash-out body.`);
  }
  return parsed.data;
}

/**
 * HTTP cash-out adapter for one anchor partner.
 *
 * Partner contract:
 * - `POST {baseUrl}/cashouts` with JSON
 *   `{ claimId, wallet, amountStroops, phoneHash }` (amount is a decimal string)
 *   and an `Idempotency-Key: cashout:{claimId}` header.
 * - `GET {baseUrl}/cashouts/{externalId}`.
 * - Both use `Authorization: Bearer {apiKey}` and return
 *   `{ externalId, status }`.
 * - Webhooks are signed with HMAC-SHA256 over `{timestamp}.{rawBody}`.
 */
export function createHttpAnchorAdapter(options: HttpAnchorAdapterOptions): AnchorAdapter {
  const baseUrl = parseAnchorBaseUrl(options.baseUrl, options.network);
  if (options.provider.trim() === "") {
    throw new Error("Anchor provider name must not be empty.");
  }
  if (options.apiKey.trim() === "") {
    throw new Error("Anchor API key must not be empty.");
  }
  if (options.webhookSecret.trim() === "") {
    throw new Error("Anchor webhook secret must not be empty.");
  }
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const now = options.now ?? (() => Date.now());
  const seenWebhooks = new Map<string, number>();

  async function request(url: string, init: RequestInit, action: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchFn(url, {
        ...init,
        redirect: "error",
        signal: controller.signal,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`anchor ${action} request failed: ${detail}`, { cause: error });
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    provider: options.provider.trim(),

    async createCashout(input: CashoutInput): Promise<CashoutResult> {
      const response = await request(
        endpointUrl(baseUrl, "cashouts"),
        {
          method: "POST",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${options.apiKey}`,
            "content-type": "application/json",
            "idempotency-key": `cashout:${input.claimId}`,
          },
          body: JSON.stringify({
            claimId: input.claimId,
            wallet: input.wallet,
            amountStroops: input.amountStroops.toString(),
            phoneHash: input.phoneHash,
          }),
        },
        "cash-out create",
      );
      const data = await readCashoutResponse(response, "cash-out create");
      const status = mapAnchorStatus(data.status);
      if (status === "reversed") {
        throw new Error("anchor cash-out create returned a reversed status.");
      }
      return { externalId: data.externalId, status };
    },

    async getCashoutStatus(externalId: string): Promise<CashoutResult> {
      if (externalId.trim() === "") {
        throw new Error("cash-out external ID must not be empty.");
      }
      const response = await request(
        endpointUrl(baseUrl, `cashouts/${encodeURIComponent(externalId)}`),
        {
          method: "GET",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${options.apiKey}`,
          },
        },
        "cash-out status",
      );
      const data = await readCashoutResponse(response, "cash-out status");
      if (data.externalId !== externalId) {
        throw new Error("anchor cash-out status returned a different external ID.");
      }
      return { externalId: data.externalId, status: mapAnchorStatus(data.status) };
    },

    verifyWebhook(input: AnchorWebhookInput): boolean {
      const timestampText = input.timestamp?.trim() ?? "";
      if (!/^\d{1,12}$/.test(timestampText)) {
        return false;
      }
      const timestamp = Number(timestampText);
      const nowSec = Math.floor(now() / 1000);
      if (Math.abs(nowSec - timestamp) > WEBHOOK_TOLERANCE_SECS) {
        return false;
      }
      const signatureText = input.signature.trim().replace(/^sha256=/i, "");
      if (!HEX64.test(signatureText)) {
        return false;
      }
      const expected = createHmac("sha256", options.webhookSecret)
        .update(`${timestampText}.${input.rawBody}`)
        .digest();
      const provided = Buffer.from(signatureText, "hex");
      if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
        return false;
      }
      for (const [key, expiry] of seenWebhooks) {
        if (expiry < nowSec) {
          seenWebhooks.delete(key);
        }
      }
      const key = signatureText.toLowerCase();
      if (seenWebhooks.has(key)) {
        return false;
      }
      seenWebhooks.set(key, timestamp + WEBHOOK_TOLERANCE_SECS);
      return true;
    },
  };
}
