import { createHash } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";
import type { AnchorSettings } from "../handlers.ts";
import type { AnchorAdapter } from "../payouts/anchor-adapter.ts";
import type { CashoutRow, CashoutStore } from "../payouts/cashout-store.ts";
import {
  createHttpAnchorAdapter,
  parseAnchorBaseUrl,
} from "../payouts/http-anchor-adapter.ts";
import { canApplyStatus, mapAnchorStatus } from "../payouts/status.ts";
import type { WorkerEnv } from "../env.ts";

export const HEALTH_PATH = "/health";
export const ANCHOR_WEBHOOK_PATH = "/webhooks/anchor";
export const ANCHOR_SIGNATURE_HEADER = "x-anchor-signature";
export const ANCHOR_TIMESTAMP_HEADER = "x-anchor-timestamp";
const MAX_BODY_BYTES = 64 * 1024;

const webhookPayloadSchema = z.object({
  claimId: z.string().uuid(),
  externalId: z.string().trim().min(1),
  status: z.string().trim().min(1),
});

type StoredCashoutStatus = ReturnType<typeof mapAnchorStatus>;

export type AnchorWebhookStore = Pick<
  CashoutStore,
  | "loadCashoutByClaim"
  | "updateCashoutStatus"
  | "recordCashoutReversal"
  | "recordWebhookSignature"
>;

export interface AnchorWebhookHandlerOptions {
  anchor: AnchorSettings | null;
  network: WorkerEnv["STELLAR_NETWORK"];
  store: AnchorWebhookStore;
  now?: () => number;
  logger?: (entry: Record<string, unknown>) => void;
}

export type AnchorWebhookHandler = (
  request: IncomingMessage,
  response: ServerResponse,
) => Promise<void>;

export interface StartAnchorWebhookServerOptions
  extends AnchorWebhookHandlerOptions {
  host?: string;
  /** Port 0 lets the OS choose a free port, which is useful in tests. */
  port?: number;
}

export interface StartedAnchorWebhookServer {
  server: Server;
  url: string;
  port: number;
  stop(): Promise<void>;
}

function defaultLogger(entry: Record<string, unknown>): void {
  console.log(JSON.stringify({ service: "worker", ...entry }));
}

function headerValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value ?? null;
}

function sendJson(
  response: ServerResponse,
  status: number,
  body: Record<string, unknown>,
): void {
  if (response.writableEnded) {
    return;
  }
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

function readRawBody(
  request: IncomingMessage,
  limitBytes: number,
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    request.on("data", (chunk: Buffer) => {
      if (tooLarge) {
        return;
      }
      size += chunk.length;
      if (size > limitBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      resolve(tooLarge ? null : Buffer.concat(chunks).toString("utf8"));
    });
    request.on("error", reject);
  });
}

/** Build the request handler for signed anchor cash-out webhooks. */
export function createAnchorWebhookHandler(
  options: AnchorWebhookHandlerOptions,
): AnchorWebhookHandler {
  const logger = options.logger ?? defaultLogger;
  let adapter: AnchorAdapter | null = null;
  if (options.anchor) {
    parseAnchorBaseUrl(options.anchor.baseUrl, options.network);
    adapter = createHttpAnchorAdapter({
      ...options.anchor,
      network: options.network,
      ...(options.now ? { now: options.now } : {}),
    });
  } else if (options.network !== "local" && options.network !== "testnet") {
    throw new Error("Anchor webhook server supports Stellar local and Testnet only.");
  }

  return async (request, response) => {
    try {
      const path = new URL(request.url ?? "/", "http://worker.local").pathname;
      if (path === HEALTH_PATH) {
        if (request.method !== "GET") {
          response.setHeader("allow", "GET");
          sendJson(response, 405, { error: "METHOD_NOT_ALLOWED" });
          return;
        }
        sendJson(response, 200, {
          status: "ok",
          service: "worker",
          network: options.network,
          anchorConfigured: adapter !== null,
        });
        return;
      }
      if (path !== ANCHOR_WEBHOOK_PATH) {
        sendJson(response, 404, { error: "NOT_FOUND" });
        return;
      }
      if (request.method !== "POST") {
        response.setHeader("allow", "POST");
        sendJson(response, 405, { error: "METHOD_NOT_ALLOWED" });
        return;
      }
      if (!adapter) {
        sendJson(response, 503, { error: "ANCHOR_NOT_CONFIGURED" });
        return;
      }

      const rawBody = await readRawBody(request, MAX_BODY_BYTES);
      if (rawBody === null) {
        sendJson(response, 413, { error: "BODY_TOO_LARGE" });
        return;
      }

      const signature = headerValue(request.headers[ANCHOR_SIGNATURE_HEADER]);
      const timestamp = headerValue(request.headers[ANCHOR_TIMESTAMP_HEADER]);
      if (
        !signature ||
        !adapter.verifyWebhook({ rawBody, signature, timestamp })
      ) {
        sendJson(response, 401, { error: "INVALID_SIGNATURE" });
        return;
      }
      const signatureHash = createHash("sha256")
        .update(signature.trim().replace(/^sha256=/i, "").toLowerCase())
        .digest("hex");
      const nowMs = options.now?.() ?? Date.now();
      const fresh = await options.store.recordWebhookSignature(
        adapter.provider,
        signatureHash,
        new Date(nowMs + 10 * 60_000),
        new Date(nowMs),
      );
      if (!fresh) {
        sendJson(response, 401, { error: "REPLAYED_SIGNATURE" });
        return;
      }

      let json: unknown;
      try {
        json = JSON.parse(rawBody);
      } catch {
        sendJson(response, 400, { error: "INVALID_JSON" });
        return;
      }
      const parsed = webhookPayloadSchema.safeParse(json);
      if (!parsed.success) {
        sendJson(response, 400, { error: "INVALID_PAYLOAD" });
        return;
      }
      const payload = parsed.data;

      let status: StoredCashoutStatus;
      try {
        status = mapAnchorStatus(payload.status);
      } catch {
        sendJson(response, 400, { error: "UNKNOWN_STATUS" });
        return;
      }

      const existing: CashoutRow | null =
        await options.store.loadCashoutByClaim(payload.claimId);
      if (!existing) {
        sendJson(response, 404, { error: "CASHOUT_NOT_FOUND" });
        return;
      }
      if (existing.externalId !== payload.externalId) {
        sendJson(response, 409, { error: "EXTERNAL_ID_MISMATCH" });
        return;
      }
      if (!canApplyStatus(existing.status, status)) {
        sendJson(response, 409, { error: "STATUS_CONFLICT" });
        return;
      }

      if (status === "reversed") {
        if (existing.status !== "reversed") {
          const moved = await options.store.recordCashoutReversal(payload.claimId);
          if (!moved) {
            sendJson(response, 409, { error: "STATUS_CONFLICT" });
            return;
          }
        }
      } else {
        const changed = await options.store.updateCashoutStatus({
          claimId: payload.claimId,
          externalId: payload.externalId,
          status,
        });
        if (!changed) {
          sendJson(response, 409, { error: "STATUS_CONFLICT" });
          return;
        }
      }

      logger({
        level: "info",
        message: "Anchor webhook applied",
        claimId: payload.claimId,
        externalId: payload.externalId,
        status,
      });
      sendJson(response, 200, {
        action: "updated",
        claimId: payload.claimId,
        externalId: payload.externalId,
        status,
      });
    } catch (error) {
      logger({
        level: "error",
        message: "Anchor webhook failed",
        err: String(error),
      });
      sendJson(response, 500, { error: "INTERNAL_ERROR" });
    }
  };
}

/** Start the worker webhook listener. It refuses Mainnet before binding. */
export async function startAnchorWebhookServer(
  options: StartAnchorWebhookServerOptions,
): Promise<StartedAnchorWebhookServer> {
  if (options.network !== "local" && options.network !== "testnet") {
    throw new Error("Anchor webhook server supports Stellar local and Testnet only.");
  }
  const logger = options.logger ?? defaultLogger;
  const handler = createAnchorWebhookHandler(options);
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 3002;
  const server = createServer((request, response) => {
    void handler(request, response);
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => {
      reject(error);
    };
    server.once("error", onError);
    server.listen(port, host, () => {
      server.off("error", onError);
      resolve();
    });
  });

  const address = server.address() as AddressInfo | null;
  const boundPort = address?.port ?? port;
  const url = `http://${host}:${boundPort}`;
  logger({
    level: "info",
    message: "Worker HTTP server listening",
    healthUrl: `${url}${HEALTH_PATH}`,
    webhookUrl: `${url}${ANCHOR_WEBHOOK_PATH}`,
    network: options.network,
  });

  return {
    server,
    url,
    port: boundPort,
    stop: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
