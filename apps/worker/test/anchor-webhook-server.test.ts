import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CashoutRow } from "../src/payouts/cashout-store.ts";
import {
  ANCHOR_SIGNATURE_HEADER,
  ANCHOR_TIMESTAMP_HEADER,
  ANCHOR_WEBHOOK_PATH,
  startAnchorWebhookServer,
  type AnchorWebhookStore,
  type StartedAnchorWebhookServer,
} from "../src/webhooks/server.ts";

const SECRET = "webhook-secret";
const ANCHOR = {
  provider: "pilot-anchor",
  baseUrl: "https://anchor.example/api",
  apiKey: "test-key",
  webhookSecret: SECRET,
};

function sign(timestamp: string, rawBody: string): string {
  return createHmac("sha256", SECRET).update(`${timestamp}.${rawBody}`).digest("hex");
}

function fakeStore() {
  const rows = new Map<string, CashoutRow>();
  const updates: Array<{ claimId: string; externalId: string; status: string }> = [];
  const reversals: string[] = [];
  const signatures = new Set<string>();
  const store: AnchorWebhookStore = {
    loadCashoutByClaim: async (claimId) => rows.get(claimId) ?? null,
    updateCashoutStatus: async (row) => {
      updates.push(row);
      const previous = rows.get(row.claimId);
      if (!previous) {
        return false;
      }
      rows.set(row.claimId, { ...previous, externalId: row.externalId, status: row.status });
      return true;
    },
    recordCashoutReversal: async (claimId) => {
      reversals.push(claimId);
      const previous = rows.get(claimId);
      if (!previous) {
        return false;
      }
      rows.set(claimId, { ...previous, status: "reversed" });
      return true;
    },
    recordWebhookSignature: async (provider, signatureHash) => {
      const key = `${provider}:${signatureHash}`;
      if (signatures.has(key)) {
        return false;
      }
      signatures.add(key);
      return true;
    },
  };
  return { rows, updates, reversals, signatures, store };
}

let server: StartedAnchorWebhookServer;
let fixture: ReturnType<typeof fakeStore>;

beforeAll(async () => {
  fixture = fakeStore();
  server = await startAnchorWebhookServer({
    anchor: ANCHOR,
    network: "testnet",
    store: fixture.store,
    host: "127.0.0.1",
    port: 0,
    logger: () => {},
  });
});

afterAll(async () => {
  await server.stop();
});

beforeEach(() => {
  fixture.rows.clear();
  fixture.updates.length = 0;
  fixture.reversals.length = 0;
  fixture.signatures.clear();
});

function seed(status: string): { claimId: string; externalId: string } {
  const claimId = randomUUID();
  const externalId = `ext-${claimId.slice(0, 8)}`;
  fixture.rows.set(claimId, {
    claimId,
    provider: "pilot-anchor",
    externalId,
    status,
  });
  return { claimId, externalId };
}

async function postWebhook(
  rawBody: string,
  options: {
    signature?: string | null;
    timestamp?: string | null;
    method?: string;
    path?: string;
  } = {},
): Promise<Response> {
  const timestamp = options.timestamp === undefined ? String(Math.floor(Date.now() / 1000)) : options.timestamp;
  const headers: Record<string, string> = { "content-type": "application/json" };
  const signature =
    options.signature === undefined
      ? timestamp === null
        ? null
        : sign(timestamp, rawBody)
      : options.signature;
  if (signature !== null) {
    headers[ANCHOR_SIGNATURE_HEADER] = signature;
  }
  if (timestamp !== null) {
    headers[ANCHOR_TIMESTAMP_HEADER] = timestamp;
  }
  return fetch(`${server.url}${options.path ?? ANCHOR_WEBHOOK_PATH}`, {
    method: options.method ?? "POST",
    headers,
    body: options.method === "GET" ? undefined : rawBody,
  });
}

describe("anchor webhook server", () => {
  it("updates a cash-out to paid and returns 200", async () => {
    const { claimId, externalId } = seed("pending");
    const rawBody = JSON.stringify({ claimId, externalId, status: "completed" });

    const response = await postWebhook(rawBody);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual({
      action: "updated",
      claimId,
      externalId,
      status: "paid",
    });
    expect(fixture.updates).toStrictEqual([{ claimId, externalId, status: "paid" }]);
    expect(fixture.rows.get(claimId)?.status).toBe("paid");
  });

  it("records a reversal without touching a paid status twice", async () => {
    const { claimId, externalId } = seed("paid");
    const rawBody = JSON.stringify({ claimId, externalId, status: "refunded" });

    const response = await postWebhook(rawBody);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ status: "reversed" });
    expect(fixture.reversals).toStrictEqual([claimId]);
    expect(fixture.rows.get(claimId)?.status).toBe("reversed");
  });

  it("rejects missing, tampered, stale, and replayed signatures with 401", async () => {
    const { claimId, externalId } = seed("pending");
    const rawBody = JSON.stringify({ claimId, externalId, status: "paid" });

    expect((await postWebhook(rawBody, { signature: null })).status).toBe(401);
    expect((await postWebhook(rawBody, { timestamp: null })).status).toBe(401);
    expect(
      (await postWebhook(rawBody, { signature: sign("1700000000", rawBody) })).status,
    ).toBe(401);
    const current = String(Math.floor(Date.now() / 1000));
    expect(
      (await postWebhook(`${rawBody} `, { timestamp: current, signature: sign(current, rawBody) }))
        .status,
    ).toBe(401);
    const stale = String(Math.floor(Date.now() / 1000) - 301);
    expect((await postWebhook(rawBody, { timestamp: stale })).status).toBe(401);

    expect((await postWebhook(rawBody)).status).toBe(200);
    expect((await postWebhook(rawBody)).status).toBe(401);
    expect(fixture.rows.get(claimId)?.status).toBe("paid");
  });

  it("rejects malformed bodies and unknown statuses with 400", async () => {
    expect((await postWebhook("not json")).status).toBe(400);

    const badPayload = JSON.stringify({ claimId: "not-a-uuid", externalId: "ext-1", status: "paid" });
    expect((await postWebhook(badPayload)).status).toBe(400);

    const { claimId, externalId } = seed("pending");
    const unknown = JSON.stringify({ claimId, externalId, status: "mystery" });
    expect((await postWebhook(unknown)).status).toBe(400);
  });

  it("refuses unknown claims, mismatched IDs, and status conflicts", async () => {
    const missing = randomUUID();
    const missingBody = JSON.stringify({
      claimId: missing,
      externalId: "ext-missing",
      status: "paid",
    });
    expect((await postWebhook(missingBody)).status).toBe(404);

    const { claimId, externalId } = seed("pending");
    const mismatch = JSON.stringify({ claimId, externalId: "ext-other", status: "paid" });
    expect((await postWebhook(mismatch)).status).toBe(409);

    fixture.rows.set(claimId, {
      claimId,
      provider: "pilot-anchor",
      externalId,
      status: "paid",
    });
    const downgrade = JSON.stringify({ claimId, externalId, status: "failed" });
    expect((await postWebhook(downgrade)).status).toBe(409);
    expect(fixture.rows.get(claimId)?.status).toBe("paid");
  });

  it("returns 405 for other methods and 404 for other paths", async () => {
    const { claimId, externalId } = seed("pending");
    const rawBody = JSON.stringify({ claimId, externalId, status: "paid" });

    expect((await postWebhook(rawBody, { method: "GET" })).status).toBe(405);
    expect((await postWebhook(rawBody, { path: "/webhooks/other" })).status).toBe(404);
  });
});

describe("anchor webhook server guards", () => {
  it("returns 503 when anchor settings are blank and still serves health", async () => {
    const fixture = fakeStore();
    const server = await startAnchorWebhookServer({
      anchor: null,
      network: "testnet",
      store: fixture.store,
      host: "127.0.0.1",
      port: 0,
      logger: () => {},
    });
    try {
      const response = await fetch(`${server.url}${ANCHOR_WEBHOOK_PATH}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toStrictEqual({ error: "ANCHOR_NOT_CONFIGURED" });

      const health = await fetch(`${server.url}/health`);
      expect(health.status).toBe(200);
      await expect(health.json()).resolves.toStrictEqual({
        status: "ok",
        service: "worker",
        network: "testnet",
        anchorConfigured: false,
      });
    } finally {
      await server.stop();
    }
  });

  it("refuses Mainnet before binding", async () => {
    const fixture = fakeStore();
    await expect(
      startAnchorWebhookServer({
        anchor: ANCHOR,
        network: "mainnet",
        store: fixture.store,
        host: "127.0.0.1",
        port: 0,
        logger: () => {},
      }),
    ).rejects.toThrow(/local and Testnet only/i);
  });
});
