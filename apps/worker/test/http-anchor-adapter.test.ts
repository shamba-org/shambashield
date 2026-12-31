import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import {
  createHttpAnchorAdapter,
  parseAnchorBaseUrl,
} from "../src/payouts/http-anchor-adapter.ts";

const NOW_MS = 1_700_000_000_000;
const NOW_SEC = NOW_MS / 1000;
const BASE_URL = "http://127.0.0.1:4010/api";
const SECRET = "webhook-secret";

interface CapturedRequest {
  url: string;
  method: string;
  headers: Headers;
  body: string;
}

function fakeFetch(
  responder: (request: CapturedRequest) => Response | Promise<Response>,
): { fetchFn: typeof fetch; requests: CapturedRequest[] } {
  const requests: CapturedRequest[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const body = typeof init?.body === "string" ? init.body : "";
    const request = {
      url,
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body,
    };
    requests.push(request);
    return responder(request);
  }) as typeof fetch;
  return { fetchFn, requests };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function adapter(fetchFn: typeof fetch, overrides: Record<string, unknown> = {}) {
  return createHttpAnchorAdapter({
    provider: "pilot-anchor",
    baseUrl: BASE_URL,
    apiKey: "test-key",
    webhookSecret: SECRET,
    network: "testnet",
    fetchFn,
    now: () => NOW_MS,
    ...overrides,
  });
}

function sign(timestamp: string, rawBody: string): string {
  return createHmac("sha256", SECRET).update(`${timestamp}.${rawBody}`).digest("hex");
}

describe("parseAnchorBaseUrl", () => {
  it("allows https and loopback http for local and testnet", () => {
    expect(parseAnchorBaseUrl("https://anchor.example/api", "testnet").hostname).toBe(
      "anchor.example",
    );
    expect(parseAnchorBaseUrl("http://127.0.0.1:4010", "local").hostname).toBe("127.0.0.1");
    expect(parseAnchorBaseUrl("http://localhost:4010", "testnet").hostname).toBe("localhost");
  });

  it("refuses Mainnet, non-loopback http, credentials, and other schemes", () => {
    expect(() => parseAnchorBaseUrl("https://anchor.example", "mainnet")).toThrow(
      /local and Testnet only/i,
    );
    expect(() => parseAnchorBaseUrl("http://anchor.example", "testnet")).toThrow(/https/i);
    expect(() => parseAnchorBaseUrl("https://user:pass@anchor.example", "testnet")).toThrow(
      /credentials/i,
    );
    expect(() => parseAnchorBaseUrl("ftp://127.0.0.1", "local")).toThrow(/https or http/i);
  });
});

describe("http anchor adapter requests", () => {
  it("creates a cash-out with auth, idempotency key, and string amount", async () => {
    const { fetchFn, requests } = fakeFetch(() =>
      jsonResponse({ externalId: "ext-1", status: "processing" }),
    );
    const client = adapter(fetchFn);

    const result = await client.createCashout({
      claimId: "00000000-0000-0000-0000-000000000001",
      wallet: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      amountStroops: 25_0000000n,
      phoneHash: "ab".repeat(32),
    });

    expect(result).toStrictEqual({ externalId: "ext-1", status: "pending" });
    expect(requests).toHaveLength(1);
    const request = requests[0]!;
    expect(request.method).toBe("POST");
    expect(request.url).toBe("http://127.0.0.1:4010/api/cashouts");
    expect(request.headers.get("authorization")).toBe("Bearer test-key");
    expect(request.headers.get("idempotency-key")).toBe(
      "cashout:00000000-0000-0000-0000-000000000001",
    );
    expect(JSON.parse(request.body)).toStrictEqual({
      claimId: "00000000-0000-0000-0000-000000000001",
      wallet: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      amountStroops: "250000000",
      phoneHash: "ab".repeat(32),
    });
  });

  it("reads status with an encoded external ID and maps reversals", async () => {
    const { fetchFn, requests } = fakeFetch(() =>
      jsonResponse({ externalId: "ext/1", status: "refunded" }),
    );
    const client = adapter(fetchFn);

    const result = await client.getCashoutStatus("ext/1");

    expect(result).toStrictEqual({ externalId: "ext/1", status: "reversed" });
    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe("http://127.0.0.1:4010/api/cashouts/ext%2F1");
  });

  it("rejects failed HTTP responses, bad bodies, mismatched IDs, and unknown statuses", async () => {
    const claim = {
      claimId: "00000000-0000-0000-0000-000000000001",
      wallet: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      amountStroops: 1n,
      phoneHash: "cd".repeat(32),
    };

    await expect(
      adapter(fakeFetch(() => jsonResponse({ error: "down" }, 503)).fetchFn).createCashout(claim),
    ).rejects.toThrow(/HTTP 503/);

    await expect(
      adapter(fakeFetch(() => new Response("not json", { status: 200 })).fetchFn).createCashout(claim),
    ).rejects.toThrow(/invalid JSON/i);

    await expect(
      adapter(
        fakeFetch(() => jsonResponse({ externalId: "", status: "pending" })).fetchFn,
      ).createCashout(claim),
    ).rejects.toThrow(/invalid cash-out body/i);

    await expect(
      adapter(
        fakeFetch(() => jsonResponse({ externalId: "ext-1", status: "refunded" })).fetchFn,
      ).createCashout(claim),
    ).rejects.toThrow(/reversed/i);

    await expect(
      adapter(
        fakeFetch(() => jsonResponse({ externalId: "ext-2", status: "paid" })).fetchFn,
      ).getCashoutStatus("ext-1"),
    ).rejects.toThrow(/different external ID/i);

    await expect(
      adapter(
        fakeFetch(() => jsonResponse({ externalId: "ext-1", status: "mystery" })).fetchFn,
      ).getCashoutStatus("ext-1"),
    ).rejects.toThrow(RangeError);
  });

  it("talks to a real local HTTP partner server", async () => {
    const server = createServer((request: IncomingMessage, response: ServerResponse) => {
      if (request.method === "POST" && request.url === "/cashouts") {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ externalId: "local-1", status: "pending" }));
        return;
      }
      if (request.method === "GET" && request.url === "/cashouts/local-1") {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ externalId: "local-1", status: "completed" }));
        return;
      }
      response.writeHead(404);
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("local test server did not bind a port.");
    }
    try {
      const client = adapter(fetch as typeof fetch, {
        baseUrl: `http://127.0.0.1:${address.port}`,
        network: "local",
      });
      const created = await client.createCashout({
        claimId: "00000000-0000-0000-0000-000000000001",
        wallet: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
        amountStroops: 1n,
        phoneHash: "ef".repeat(32),
      });
      expect(created).toStrictEqual({ externalId: "local-1", status: "pending" });
      await expect(client.getCashoutStatus("local-1")).resolves.toStrictEqual({
        externalId: "local-1",
        status: "paid",
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});

describe("http anchor webhook verification", () => {
  const rawBody = JSON.stringify({ externalId: "ext-1", status: "paid" });

  it("accepts a valid signature with a recent timestamp", () => {
    const client = adapter(fakeFetch(() => jsonResponse({})).fetchFn);
    const timestamp = String(NOW_SEC);
    expect(
      client.verifyWebhook({
        rawBody,
        signature: `sha256=${sign(timestamp, rawBody)}`,
        timestamp,
      }),
    ).toBe(true);
  });

  it("rejects tampered bodies, wrong secrets, old timestamps, and replays", () => {
    const client = adapter(fakeFetch(() => jsonResponse({})).fetchFn);
    const timestamp = String(NOW_SEC);
    const signature = sign(timestamp, rawBody);

    expect(client.verifyWebhook({ rawBody, signature, timestamp: null })).toBe(false);
    expect(
      client.verifyWebhook({ rawBody: `${rawBody} `, signature, timestamp }),
    ).toBe(false);
    expect(
      client.verifyWebhook({ rawBody, signature: sign(timestamp, rawBody), timestamp: String(NOW_SEC - 301) }),
    ).toBe(false);
    const otherSecret = adapter(fakeFetch(() => jsonResponse({})).fetchFn, {
      webhookSecret: "other-secret",
    });
    expect(otherSecret.verifyWebhook({ rawBody, signature, timestamp })).toBe(false);

    expect(client.verifyWebhook({ rawBody, signature, timestamp })).toBe(true);
    expect(client.verifyWebhook({ rawBody, signature, timestamp })).toBe(false);
  });
});
